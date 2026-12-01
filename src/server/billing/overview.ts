import 'server-only';
import { sql } from 'kysely';
import { dbCents } from '@/lib/money';
import { addDays, isDate, monthStart, today, weekStart } from '@/lib/time';
import type { ClinicUser } from '../auth/session';
import { clinicDb, tables } from '../db';
import { UserError } from '../errors';
import { rangeOf } from './reports';

export const PERIODS = {
  today: 'Today',
  yesterday: 'Yesterday',
  '7days': 'Last 7 days',
  week: 'This week',
  month: 'This month',
  custom: 'Choose days',
} as const;
export type Period = keyof typeof PERIODS;

export function periodOf(asked: string | undefined, from?: string, to?: string): { period: Period; from: string; to: string } {
  const now = today();
  if (asked === 'custom' || (!asked && isDate(from))) return { period: 'custom', ...rangeOf(from, to, addDays(now, -6)) };
  if (asked === 'yesterday') return { period: 'yesterday', from: addDays(now, -1), to: addDays(now, -1) };
  if (asked === '7days') return { period: '7days', from: addDays(now, -6), to: now };
  if (asked === 'week') return { period: 'week', from: weekStart(now), to: now };
  if (asked === 'month') return { period: 'month', from: monthStart(now), to: now };
  return { period: 'today', from: now, to: now };
}

/** The same number of days, just before. */
export function before(from: string, to: string) {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}

type Scope = { from: string; to: string; doctorId?: string; sessionId?: string };

async function people(user: ClinicUser, f: Scope) {
  const t = tables(user.schema);
  const { rows } = await sql<{
    booked: number;
    seen: number;
    waiting: number;
    with_doctor: number;
    cancelled: number;
    missed: number;
    patients: number;
    fresh: number;
    wait: number | null;
  }>`
    SELECT COUNT(*) FILTER (WHERE a.status = 'CONFIRMED')::int AS booked,
      COUNT(*) FILTER (WHERE q.state = 'COMPLETED')::int AS seen,
      COUNT(*) FILTER (WHERE q.state IN ('WAITING', 'CALLED', 'HELD', 'SKIPPED'))::int AS waiting,
      COUNT(*) FILTER (WHERE q.state = 'IN_SERVICE')::int AS with_doctor,
      COUNT(*) FILTER (WHERE a.status = 'CANCELLED')::int AS cancelled,
      COUNT(*) FILTER (WHERE q.state = 'NO_SHOW')::int AS missed,
      COUNT(DISTINCT a.patient_id) FILTER (WHERE a.status = 'CONFIRMED')::int AS patients,
      COUNT(DISTINCT a.patient_id) FILTER (WHERE a.status = 'CONFIRMED' AND (p.created_at AT TIME ZONE 'Asia/Colombo')::date BETWEEN ${f.from}::date AND ${f.to}::date)::int AS fresh,
      (AVG(EXTRACT(EPOCH FROM (q.service_started_at - q.checked_in_at)) / 60)
        FILTER (WHERE q.state = 'COMPLETED' AND q.service_started_at >= q.checked_in_at))::float AS wait
    FROM ${t('appointments')} a
    JOIN ${t('consultation_sessions')} s ON s.id = a.session_id
    JOIN ${t('patients')} p ON p.id = a.patient_id
    LEFT JOIN ${t('queue_entries')} q ON q.appointment_id = a.id
    WHERE s.local_date BETWEEN ${f.from}::date AND ${f.to}::date
      AND (${f.doctorId ?? null}::uuid IS NULL OR s.doctor_id = ${f.doctorId ?? null}::uuid) AND (${f.sessionId ?? null}::uuid IS NULL OR s.id = ${f.sessionId ?? null}::uuid)`.execute(
    clinicDb(user.schema),
  );
  return rows[0] as (typeof rows)[number];
}

/** With a doctor or session chosen, only money from their bookings counts. */
async function money(user: ClinicUser, f: Scope) {
  const t = tables(user.schema);
  const scoped = Boolean(f.doctorId || f.sessionId);
  const mine = (bill: string) =>
    scoped
      ? sql`AND EXISTS (SELECT 1 FROM ${t('invoices')} z JOIN ${t('appointments')} a ON a.id = z.appointment_id JOIN ${t('consultation_sessions')} s ON s.id = a.session_id
          WHERE z.id = ${sql.raw(bill)} AND (${f.doctorId ?? null}::uuid IS NULL OR s.doctor_id = ${f.doctorId ?? null}::uuid) AND (${f.sessionId ?? null}::uuid IS NULL OR s.id = ${f.sessionId ?? null}::uuid))`
      : sql``;
  const on = (c: string) => sql`(${sql.raw(c)} AT TIME ZONE 'Asia/Colombo')::date BETWEEN ${f.from}::date AND ${f.to}::date`;
  const { rows } = await sql<{ billed: string; cash: string; card: string; bank: string; taken: string; refunds: string; owed: string }>`
    SELECT v.billed, v.owed, p.*, r.refunds FROM
      (SELECT COALESCE(SUM(i.invoice_total), 0) AS billed, COALESCE(SUM(b.balance) FILTER (WHERE b.balance > 0), 0) AS owed
        FROM ${t('invoices')} i JOIN ${t('bill_totals')} b ON b.invoice_id = i.id WHERE i.status = 'ISSUED' AND ${on('i.issued_at')} ${mine('i.id')}) v,
      (SELECT COALESCE(SUM(y.amount) FILTER (WHERE y.method = 'CASH'), 0) AS cash, COALESCE(SUM(y.amount) FILTER (WHERE y.method = 'CARD_EXTERNAL'), 0) AS card,
        COALESCE(SUM(y.amount) FILTER (WHERE y.method = 'BANK_TRANSFER'), 0) AS bank, COALESCE(SUM(y.amount), 0) AS taken
        FROM ${t('payments')} y WHERE ${on('y.recorded_at')} ${mine('y.invoice_id')}) p,
      (SELECT COALESCE(SUM(x.amount), 0) AS refunds FROM ${t('payment_refunds')} x JOIN ${t('payments')} y ON y.id = x.payment_id WHERE ${on('x.recorded_at')} ${mine('y.invoice_id')}) r`.execute(
    clinicDb(user.schema),
  );
  const daily = await sql<{ d: string; taken: string }>`
    SELECT (y.recorded_at AT TIME ZONE 'Asia/Colombo')::date::text AS d, SUM(y.amount) AS taken FROM ${t('payments')} y
    WHERE ${on('y.recorded_at')} ${mine('y.invoice_id')} GROUP BY 1`.execute(clinicDb(user.schema));
  return { ...(rows[0] as (typeof rows)[number]), daily: new Map(daily.rows.map((x) => [x.d, x.taken])) };
}

const change = (now: number, was: number) => (was > 0 ? Math.round(((now - was) / was) * 100) : null);

export async function readOverview(user: ClinicUser, f: Scope) {
  if (user.role !== 'MANAGER') throw new UserError('You cannot see this.');
  const t = tables(user.schema);
  const c = clinicDb(user.schema);
  const old = { ...f, ...before(f.from, f.to) };
  const who = sql`(${f.doctorId ?? null}::uuid IS NULL OR s.doctor_id = ${f.doctorId ?? null}::uuid) AND (${f.sessionId ?? null}::uuid IS NULL OR s.id = ${f.sessionId ?? null}::uuid)`;
  const on = sql`s.local_date BETWEEN ${f.from}::date AND ${f.to}::date`;
  const [p, m, p0, m0, places, days, doctors, hours, sessions] = await Promise.all([
    people(user, f),
    money(user, f),
    people(user, old),
    money(user, old),
    sql<{
      n: number;
    }>`SELECT COALESCE(SUM(s.capacity), 0)::int AS n FROM ${t('consultation_sessions')} s WHERE ${on} AND s.status <> 'CANCELLED' AND ${who}`.execute(c),
    sql<{ d: string; booked: number; seen: number; cancelled: number }>`
      SELECT g.d::date::text AS d, COUNT(a.id) FILTER (WHERE a.status = 'CONFIRMED')::int AS booked, COUNT(a.id) FILTER (WHERE q.state = 'COMPLETED')::int AS seen,
        COUNT(a.id) FILTER (WHERE a.status = 'CANCELLED')::int AS cancelled
      FROM generate_series(${f.from}::date, ${f.to}::date, '1 day') AS g(d)
      LEFT JOIN ${t('consultation_sessions')} s ON s.local_date = g.d::date AND ${who}
      LEFT JOIN ${t('appointments')} a ON a.session_id = s.id LEFT JOIN ${t('queue_entries')} q ON q.appointment_id = a.id
      GROUP BY g.d ORDER BY g.d`.execute(c),
    sql<{ id: string; name: string; sessions: number; booked: number; seen: number }>`
      SELECT d.id, d.display_name AS name, COUNT(DISTINCT s.id)::int AS sessions, COUNT(a.id)::int AS booked, COUNT(a.id) FILTER (WHERE q.state = 'COMPLETED')::int AS seen
      FROM ${t('doctors')} d
      LEFT JOIN ${t('consultation_sessions')} s ON s.doctor_id = d.id AND ${on} AND s.status <> 'CANCELLED' AND ${who}
      LEFT JOIN ${t('appointments')} a ON a.session_id = s.id AND a.status = 'CONFIRMED' LEFT JOIN ${t('queue_entries')} q ON q.appointment_id = a.id
      WHERE (d.status = 'ACTIVE' OR s.id IS NOT NULL) AND (${f.doctorId ?? null}::uuid IS NULL OR d.id = ${f.doctorId ?? null}::uuid)
      GROUP BY d.id ORDER BY seen DESC, booked DESC, lower(d.display_name) LIMIT 50`.execute(c),
    sql<{ h: number; n: number }>`
      SELECT EXTRACT(HOUR FROM q.checked_in_at AT TIME ZONE 'Asia/Colombo')::int AS h, COUNT(*)::int AS n
      FROM ${t('queue_entries')} q JOIN ${t('consultation_sessions')} s ON s.id = q.session_id WHERE q.checked_in_at IS NOT NULL AND ${on} AND ${who} GROUP BY 1 ORDER BY 1`.execute(
      c,
    ),
    c
      .selectFrom('consultation_sessions as s')
      .innerJoin('doctors as d', 'd.id', 's.doctor_id')
      .select(['s.id', 's.local_date', 's.start_at', 'd.display_name'])
      .where(sql<boolean>`${on}`)
      .where('s.status', '<>', 'CANCELLED')
      .$if(Boolean(f.doctorId), (q) => q.where('s.doctor_id', '=', f.doctorId ?? ''))
      .orderBy('s.start_at')
      .limit(200)
      .execute(),
  ]);
  const hourOf = new Map(hours.rows.map((h) => [h.h, h.n]));
  const first = Math.min(8, ...hourOf.keys());
  const last = Math.max(21, ...hourOf.keys());
  const n = (v: string) => Number(dbCents(v));
  return {
    people: p,
    money: m,
    places: places.rows[0]?.n ?? 0,
    full: places.rows[0]?.n ? Math.round((p.booked / places.rows[0].n) * 100) : null,
    change: {
      booked: change(p.booked, p0.booked),
      seen: change(p.seen, p0.seen),
      billed: change(n(m.billed), n(m0.billed)),
      taken: change(n(m.taken), n(m0.taken)),
    },
    days: days.rows.map((d) => ({ ...d, taken: m.daily.get(d.d) ?? '0' })),
    doctors: doctors.rows,
    hours: Array.from({ length: last - first + 1 }, (_, i) => ({ h: first + i, n: hourOf.get(first + i) ?? 0 })),
    sessions,
  };
}

/** The few numbers on the cashier's first page. */
export async function todayMoney(user: ClinicUser) {
  if (user.role !== 'MANAGER' && user.role !== 'CASHIER') throw new UserError('You cannot see this.');
  const now = today();
  return money(user, { from: now, to: now });
}
