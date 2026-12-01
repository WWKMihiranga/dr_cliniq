import 'server-only';
import { type RawBuilder, sql } from 'kysely';
import { bookingStatus, SESSION, SETTLEMENT, SEX, SOURCE } from '@/lib/labels';
import { dbCents, plain, sum } from '@/lib/money';
import { showPhone } from '@/lib/phone';
import { type Cell, type Column, type Report, type ReportKind, reportsFor } from '@/lib/reports';
import { addDays, ageText, isDate, monthStart, showRange, today } from '@/lib/time';
import type { ClinicUser } from '../auth/session';
import { clinicDb, tables } from '../db';
import type { BookingStatus, PayMethod, QueueState, SessionStatus, Settlement, Sex } from '../db/clinic-types';
import { UserError } from '../errors';
import { noteMoney } from './settings';

export const MOST = 5000;
export type Filter = { from: string; to: string; method?: PayMethod; by?: string };
type Row = Record<string, Cell>;

/** This month so far, unless asked. At most a year, and never backwards. */
export function rangeOf(from: string | undefined, to: string | undefined, start = monthStart(today())): { from: string; to: string } {
  let a = isDate(from) ? from : start;
  let b = isDate(to) ? to : today();
  if (a > b) [a, b] = [b, a];
  if (addDays(a, 366) < b) a = addDays(b, -366);
  return { from: a, to: b };
}

const day = (column: string) => sql`(${sql.ref(column)} AT TIME ZONE 'Asia/Colombo')::date`;
const within = (column: string, f: Filter) => sql`${day(column)} BETWEEN ${f.from}::date AND ${f.to}::date`;
const total = (rows: Row[], k: string) => sum(rows.map((r) => String(r[k] ?? '0')));
const count = (rows: Row[], k: string) => String(rows.reduce((n, r) => n + Number(r[k] ?? 0), 0));
const m = (key: string, label: string): Column => ({ key, label, as: 'money' });
const n = (key: string, label: string): Column => ({ key, label, as: 'number' });

const MONEY_COLUMNS = [
  n('bills', 'Bills'),
  m('billed', 'Billed'),
  m('cash', 'Cash'),
  m('card', 'Card'),
  m('bank', 'Bank'),
  m('taken', 'Taken'),
  m('refunds', 'Given back'),
  m('net', 'Kept'),
];
const moneySummary = (rows: Row[]): Report['summary'] => [
  { label: 'Billed', value: total(rows, 'billed'), as: 'money' },
  { label: 'Cash', value: total(rows, 'cash'), as: 'money' },
  { label: 'Card', value: total(rows, 'card'), as: 'money' },
  { label: 'Bank', value: total(rows, 'bank'), as: 'money' },
  { label: 'Taken', value: total(rows, 'taken'), as: 'money' },
  { label: 'Given back', value: total(rows, 'refunds'), as: 'money' },
  { label: 'Kept', value: total(rows, 'net'), as: 'money' },
];

/** Money by doctor or by session. Bills without a booking have no doctor and fall into their own row. */
function moneyBy(schema: string, f: Filter, key: RawBuilder<unknown>) {
  const t = tables(schema);
  return sql`
    inv AS (
      SELECT i.id, i.status, i.issued_at, i.invoice_total, ${key} AS k
      FROM ${t('invoices')} i
      LEFT JOIN ${t('appointments')} a ON a.id = i.appointment_id
      LEFT JOIN ${t('consultation_sessions')} s ON s.id = a.session_id
    ),
    money AS (
      SELECT k, 1 AS bills, invoice_total AS billed, 0::numeric AS cash, 0::numeric AS card, 0::numeric AS bank, 0::numeric AS refunds
      FROM inv WHERE status = 'ISSUED' AND ${within('inv.issued_at', f)}
      UNION ALL
      SELECT inv.k, 0, 0, CASE WHEN p.method = 'CASH' THEN p.amount ELSE 0 END, CASE WHEN p.method = 'CARD_EXTERNAL' THEN p.amount ELSE 0 END,
        CASE WHEN p.method = 'BANK_TRANSFER' THEN p.amount ELSE 0 END, 0
      FROM ${t('payments')} p JOIN inv ON inv.id = p.invoice_id WHERE ${within('p.recorded_at', f)}
      UNION ALL
      SELECT inv.k, 0, 0, 0, 0, 0, r.amount
      FROM ${t('payment_refunds')} r JOIN ${t('payments')} p ON p.id = r.payment_id JOIN inv ON inv.id = p.invoice_id
      WHERE ${within('r.recorded_at', f)}
    ),
    totals AS (
      SELECT k, SUM(bills)::int AS bills, SUM(billed) AS billed, SUM(cash) AS cash, SUM(card) AS card, SUM(bank) AS bank, SUM(refunds) AS refunds
      FROM money GROUP BY k
    )`;
}
const MONEY_SELECT = sql`
  COALESCE(t.bills, 0)::int AS bills, COALESCE(t.billed, 0)::numeric(14,2) AS billed, COALESCE(t.cash, 0)::numeric(14,2) AS cash,
  COALESCE(t.card, 0)::numeric(14,2) AS card, COALESCE(t.bank, 0)::numeric(14,2) AS bank,
  COALESCE(t.cash + t.card + t.bank, 0)::numeric(14,2) AS taken, COALESCE(t.refunds, 0)::numeric(14,2) AS refunds,
  COALESCE(t.cash + t.card + t.bank - t.refunds, 0)::numeric(14,2) AS net`;

type Built = Pick<Report, 'columns' | 'rows' | 'summary'> & { note?: string };

async function money(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  const by = (c: string) => (f.by ? sql`AND ${sql.ref(c)} = ${f.by}` : sql``);
  const how = (c: string) => (f.method ? sql`AND ${sql.ref(c)} = ${f.method}` : sql``);
  const { rows } = await sql<Row>`
    WITH x AS (
      SELECT ${day('p.recorded_at')} AS d, 0::numeric AS billed, CASE WHEN p.method = 'CASH' THEN p.amount ELSE 0 END AS cash,
        CASE WHEN p.method = 'CARD_EXTERNAL' THEN p.amount ELSE 0 END AS card, CASE WHEN p.method = 'BANK_TRANSFER' THEN p.amount ELSE 0 END AS bank,
        0::numeric AS refunds, 0::numeric AS cash_back, 0::numeric AS credits, 1 AS payments
      FROM ${t('payments')} p WHERE ${within('p.recorded_at', f)} ${by('p.recorded_by')} ${how('p.method')}
      UNION ALL
      SELECT ${day('r.recorded_at')}, 0, 0, 0, 0, r.amount, CASE WHEN r.method = 'CASH' THEN r.amount ELSE 0 END, 0, 0
      FROM ${t('payment_refunds')} r WHERE ${within('r.recorded_at', f)} ${by('r.recorded_by')} ${how('r.method')}
      UNION ALL
      SELECT ${day('i.issued_at')}, i.invoice_total, 0, 0, 0, 0, 0, 0, 0
      FROM ${t('invoices')} i WHERE i.status = 'ISSUED' AND ${within('i.issued_at', f)} ${by('i.issued_by')}
      UNION ALL
      SELECT ${day('c.issued_at')}, 0, 0, 0, 0, 0, 0, c.amount, 0
      FROM ${t('invoice_credit_notes')} c WHERE ${within('c.issued_at', f)} ${by('c.issued_by')}
    )
    SELECT to_char(d, 'YYYY-MM-DD') AS day, SUM(payments)::int AS payments, SUM(billed)::numeric(14,2) AS billed, SUM(cash)::numeric(14,2) AS cash,
      SUM(card)::numeric(14,2) AS card, SUM(bank)::numeric(14,2) AS bank, SUM(cash + card + bank)::numeric(14,2) AS taken,
      SUM(refunds)::numeric(14,2) AS refunds, SUM(cash_back)::numeric(14,2) AS cash_back, SUM(credits)::numeric(14,2) AS credits,
      SUM(cash + card + bank - refunds)::numeric(14,2) AS net
    FROM x GROUP BY d HAVING SUM(payments) > 0 OR SUM(refunds) > 0 ${f.method ? sql`` : sql`OR SUM(billed) > 0 OR SUM(credits) > 0`} ORDER BY d DESC`.execute(
    clinicDb(user.schema),
  );
  const owed = await sql<{ owed: string }>`
    SELECT COALESCE(SUM(b.balance) FILTER (WHERE b.balance > 0), 0)::numeric(14,2) AS owed
    FROM ${t('bill_totals')} b JOIN ${t('invoices')} i ON i.id = b.invoice_id
    WHERE i.status = 'ISSUED' AND ${within('i.issued_at', f)} ${by('i.issued_by')}`.execute(clinicDb(user.schema));
  const cash = plain(dbCents(total(rows, 'cash')) - dbCents(total(rows, 'cash_back')));
  return {
    columns: [
      { key: 'day', label: 'Day', as: 'day' },
      n('payments', 'Payments'),
      ...(f.method ? [] : [m('billed', 'Billed')]),
      m('cash', 'Cash'),
      m('card', 'Card'),
      m('bank', 'Bank'),
      m('taken', 'Taken'),
      m('refunds', 'Given back'),
      ...(f.method ? [] : [m('credits', 'Credited')]),
      m('net', 'Kept'),
    ],
    rows,
    summary: [
      { label: 'Taken', value: total(rows, 'taken'), as: 'money' },
      { label: 'Given back', value: total(rows, 'refunds'), as: 'money' },
      { label: 'Kept', value: total(rows, 'net'), as: 'money' },
      { label: 'Cash, after cash given back', value: cash, as: 'money' },
      { label: 'Card', value: total(rows, 'card'), as: 'money' },
      { label: 'Bank', value: total(rows, 'bank'), as: 'money' },
      ...(f.method
        ? []
        : [
            { label: 'Billed', value: total(rows, 'billed'), as: 'money' as const },
            { label: 'Credited', value: total(rows, 'credits'), as: 'money' as const },
            { label: 'Still owed on these bills', value: owed.rows[0]?.owed ?? '0', as: 'money' as const },
          ]),
    ],
    note: 'This shows money received. It is not a profit statement.',
  };
}

async function bills(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  const on = sql`COALESCE(i.issued_at, i.created_at)`;
  const { rows } = await sql<Row & { settlement: Settlement }>`
    SELECT COALESCE(i.invoice_number, 'Draft') AS number, to_char((${on} AT TIME ZONE 'Asia/Colombo')::date, 'YYYY-MM-DD') AS day,
      p.patient_number, p.full_name, b.settlement, b.total, (b.paid - b.refunded) AS paid, b.credited,
      CASE WHEN i.status = 'ISSUED' THEN b.balance ELSE 0 END::numeric(14,2) AS balance
    FROM ${t('invoices')} i JOIN ${t('patients')} p ON p.id = i.patient_id JOIN ${t('bill_totals')} b ON b.invoice_id = i.id
    WHERE (${on} AT TIME ZONE 'Asia/Colombo')::date BETWEEN ${f.from}::date AND ${f.to}::date
    ORDER BY ${on} DESC LIMIT ${MOST + 1}`.execute(clinicDb(user.schema));
  const live = rows.filter((r) => r.settlement !== 'DRAFT' && r.settlement !== 'VOIDED');
  const owing = live.filter((r) => dbCents(String(r.balance)) > 0n);
  return {
    columns: [
      { key: 'number', label: 'Bill' },
      { key: 'day', label: 'Day', as: 'day' },
      { key: 'patient_number', label: 'Patient number' },
      { key: 'full_name', label: 'Patient' },
      { key: 'status', label: 'Status' },
      m('total', 'Total'),
      m('paid', 'Paid'),
      m('credited', 'Credited'),
      m('balance', 'Left to pay'),
    ],
    rows: rows.map((r) => ({ ...r, status: SETTLEMENT[r.settlement][1] })),
    summary: [
      { label: 'Issued', value: String(live.length) },
      { label: 'Drafts', value: String(rows.filter((r) => r.settlement === 'DRAFT').length) },
      { label: 'Cancelled', value: String(rows.filter((r) => r.settlement === 'VOIDED').length) },
      { label: 'Billed', value: total(live, 'total'), as: 'money' },
      { label: 'Paid', value: total(live, 'paid'), as: 'money' },
      { label: 'Left to pay', value: total(owing, 'balance'), as: 'money' },
    ],
  };
}

async function bookings(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  const { rows } = await sql<{
    ref: string;
    day: string;
    start_at: Date;
    end_at: Date;
    doctor: string;
    patient_number: string;
    full_name: string;
    queue_number: number;
    source: 'PHONE' | 'WALK_IN';
    status: BookingStatus;
    state: QueueState | null;
  }>`
    SELECT a.booking_reference AS ref, s.local_date::text AS day, s.start_at, s.end_at, d.display_name AS doctor, p.patient_number, p.full_name,
      a.queue_number, a.booking_source AS source, a.status, q.state
    FROM ${t('appointments')} a
    JOIN ${t('consultation_sessions')} s ON s.id = a.session_id JOIN ${t('doctors')} d ON d.id = s.doctor_id JOIN ${t('patients')} p ON p.id = a.patient_id
    LEFT JOIN ${t('queue_entries')} q ON q.appointment_id = a.id
    WHERE s.local_date BETWEEN ${f.from}::date AND ${f.to}::date ORDER BY s.local_date, s.start_at, a.queue_number LIMIT ${MOST + 1}`.execute(
    clinicDb(user.schema),
  );
  const how = (test: (r: (typeof rows)[number]) => boolean) => String(rows.filter(test).length);
  return {
    columns: [
      { key: 'day', label: 'Day', as: 'day' },
      { key: 'time', label: 'Session' },
      { key: 'doctor', label: 'Doctor' },
      n('number', 'Number'),
      { key: 'full_name', label: 'Patient' },
      { key: 'patient_number', label: 'Patient number' },
      { key: 'ref', label: 'Booking' },
      { key: 'source', label: 'How' },
      { key: 'status', label: 'Status' },
    ],
    rows: rows.map((r) => ({
      ref: r.ref,
      day: r.day,
      time: showRange(r.start_at, r.end_at),
      doctor: r.doctor,
      patient_number: r.patient_number,
      full_name: r.full_name,
      number: r.queue_number,
      source: SOURCE[r.source],
      status: bookingStatus(r)[1],
    })),
    summary: [
      { label: 'Bookings', value: String(rows.length) },
      { label: 'Going ahead', value: how((r) => r.status === 'CONFIRMED') },
      { label: 'Arrived', value: how((r) => r.status === 'CONFIRMED' && !['RESERVED', 'NO_SHOW', null].includes(r.state)) },
      { label: 'Seen', value: how((r) => r.state === 'COMPLETED') },
      { label: 'Did not come', value: how((r) => r.state === 'NO_SHOW') },
      { label: 'Cancelled', value: how((r) => r.status === 'CANCELLED') },
      { label: 'Moved', value: how((r) => r.status === 'RESCHEDULED') },
    ],
  };
}

async function doctors(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  // Counted separately, so one booking with several bills is never counted twice.
  const { rows } = await sql<Row>`
    SELECT d.display_name AS doctor, d.registration_number AS reg, COALESCE(d.council_number, '') AS council, COALESCE(d.specialization_name, '') AS spec,
      s.held, s.cancelled AS cancelled_sessions, b.booked, b.cancelled AS cancelled_bookings, b.seen, b.missed, COALESCE(v.billed, 0)::numeric(14,2) AS billed
    FROM ${t('doctors')} d
    CROSS JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE x.status <> 'CANCELLED')::int AS held, COUNT(*) FILTER (WHERE x.status = 'CANCELLED')::int AS cancelled, COUNT(*) AS n
      FROM ${t('consultation_sessions')} x WHERE x.doctor_id = d.id AND x.local_date BETWEEN ${f.from}::date AND ${f.to}::date
    ) s
    CROSS JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE a.status = 'CONFIRMED')::int AS booked, COUNT(*) FILTER (WHERE a.status = 'CANCELLED')::int AS cancelled,
        COUNT(*) FILTER (WHERE q.state = 'COMPLETED')::int AS seen, COUNT(*) FILTER (WHERE q.state = 'NO_SHOW')::int AS missed
      FROM ${t('appointments')} a JOIN ${t('consultation_sessions')} x ON x.id = a.session_id LEFT JOIN ${t('queue_entries')} q ON q.appointment_id = a.id
      WHERE x.doctor_id = d.id AND x.local_date BETWEEN ${f.from}::date AND ${f.to}::date
    ) b
    LEFT JOIN LATERAL (
      SELECT SUM(i.invoice_total) AS billed FROM ${t('invoices')} i JOIN ${t('appointments')} a ON a.id = i.appointment_id JOIN ${t('consultation_sessions')} x ON x.id = a.session_id
      WHERE i.status = 'ISSUED' AND x.doctor_id = d.id AND x.local_date BETWEEN ${f.from}::date AND ${f.to}::date
    ) v ON TRUE
    WHERE d.status = 'ACTIVE' OR s.n > 0 ORDER BY lower(d.display_name) LIMIT ${MOST + 1}`.execute(clinicDb(user.schema));
  return {
    columns: [
      { key: 'doctor', label: 'Doctor' },
      { key: 'reg', label: 'Clinic number' },
      { key: 'council', label: 'SLMC number' },
      { key: 'spec', label: 'Specialization' },
      n('held', 'Sessions'),
      n('cancelled_sessions', 'Cancelled sessions'),
      n('booked', 'Booked'),
      n('cancelled_bookings', 'Cancelled bookings'),
      n('seen', 'Seen'),
      n('missed', 'Did not come'),
      m('billed', 'Billed'),
    ],
    rows,
    summary: [
      { label: 'Doctors', value: String(rows.length) },
      { label: 'Sessions', value: count(rows, 'held') },
      { label: 'Booked', value: count(rows, 'booked') },
      { label: 'Seen', value: count(rows, 'seen') },
      { label: 'Billed', value: total(rows, 'billed'), as: 'money' },
    ],
  };
}

async function income(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  const { rows } = await sql<Row>`
    WITH ${moneyBy(user.schema, f, sql`s.doctor_id`)},
    held AS (
      SELECT doctor_id, COUNT(*)::int AS sessions FROM ${t('consultation_sessions')}
      WHERE local_date BETWEEN ${f.from}::date AND ${f.to}::date AND status <> 'CANCELLED' GROUP BY doctor_id
    )
    SELECT COALESCE(d.display_name, 'No booking') AS doctor, COALESCE(d.specialization_name, '') AS spec, COALESCE(h.sessions, 0)::int AS sessions, ${MONEY_SELECT}
    FROM ${t('doctors')} d FULL JOIN totals t ON t.k = d.id LEFT JOIN held h ON h.doctor_id = d.id
    WHERE d.id IS NULL OR d.status = 'ACTIVE' OR t.k IS NOT NULL OR h.sessions > 0
    ORDER BY (d.id IS NULL), COALESCE(t.cash + t.card + t.bank - t.refunds, 0) DESC, lower(d.display_name) LIMIT ${MOST + 1}`.execute(clinicDb(user.schema));
  const all = dbCents(total(rows, 'net'));
  return {
    columns: [
      { key: 'doctor', label: 'Doctor' },
      { key: 'spec', label: 'Specialization' },
      n('sessions', 'Sessions'),
      ...MONEY_COLUMNS,
      { key: 'share', label: 'Share', as: 'percent' },
    ],
    rows: rows.map((r) => ({ ...r, share: all > 0n ? ((Number(dbCents(String(r.net))) / Number(all)) * 100).toFixed(1) : '0.0' })),
    summary: moneySummary(rows),
    note: 'Money received for each doctor’s bookings. It does not take away costs or what the doctor is paid.',
  };
}

async function sessions(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  const { rows } = await sql<Row & { start_at: Date | null; end_at: Date | null; state: SessionStatus | null }>`
    WITH ${moneyBy(user.schema, f, sql`s.id`)}
    SELECT s.local_date::text AS day, s.start_at, s.end_at, COALESCE(d.display_name, 'No booking') AS doctor, s.status AS state,
      COALESCE((SELECT COUNT(*) FROM ${t('appointments')} a WHERE a.session_id = s.id AND a.status = 'CONFIRMED'), 0)::int AS booked, ${MONEY_SELECT}
    FROM ${t('consultation_sessions')} s FULL JOIN totals t ON t.k = s.id LEFT JOIN ${t('doctors')} d ON d.id = s.doctor_id
    WHERE s.id IS NULL OR t.k IS NOT NULL OR (s.local_date BETWEEN ${f.from}::date AND ${f.to}::date AND s.status <> 'CANCELLED')
    ORDER BY (s.id IS NULL), s.local_date, s.start_at, lower(d.display_name) LIMIT ${MOST + 1}`.execute(clinicDb(user.schema));
  const out = rows.map(
    ({ start_at, end_at, state, ...r }): Row => ({
      ...r,
      time: start_at && end_at ? showRange(start_at, end_at) : '',
      status: state ? SESSION[state][1] : '',
    }),
  );
  return {
    columns: [
      { key: 'day', label: 'Day', as: 'day' },
      { key: 'time', label: 'Time' },
      { key: 'doctor', label: 'Doctor' },
      { key: 'status', label: 'Status' },
      n('booked', 'Booked'),
      ...MONEY_COLUMNS,
    ],
    rows: out,
    summary: [{ label: 'Sessions', value: String(out.filter((r) => r.day).length) }, ...moneySummary(out)],
  };
}

async function patients(user: ClinicUser, f: Filter): Promise<Built> {
  const t = tables(user.schema);
  const { rows } = await sql<{
    patient_number: string;
    full_name: string;
    sex: Sex | null;
    date_of_birth: string | null;
    approximate_age_years: number | null;
    age_recorded_on: string | null;
    phone: string | null;
    registered: string;
    is_new: boolean;
    visits: number;
    last_visit: string | null;
    billed: string;
  }>`
    SELECT p.patient_number, p.full_name, p.sex, p.date_of_birth, p.approximate_age_years, p.age_recorded_on,
      (SELECT c.normalized_value FROM ${t('patient_contacts')} c WHERE c.patient_id = p.id ORDER BY c.is_primary DESC LIMIT 1) AS phone,
      ${day('p.created_at')}::text AS registered, ${within('p.created_at', f)} AS is_new, v.visits::int, v.last_visit::text,
      COALESCE((SELECT SUM(i.invoice_total) FROM ${t('invoices')} i WHERE i.patient_id = p.id AND i.status = 'ISSUED' AND ${within('i.issued_at', f)}), 0)::numeric(14,2) AS billed
    FROM ${t('patients')} p
    JOIN LATERAL (
      SELECT COUNT(*) AS visits, MAX(s.local_date) AS last_visit FROM ${t('appointments')} a JOIN ${t('consultation_sessions')} s ON s.id = a.session_id
      WHERE a.patient_id = p.id AND a.status = 'CONFIRMED' AND s.local_date BETWEEN ${f.from}::date AND ${f.to}::date
    ) v ON TRUE
    WHERE v.visits > 0 OR ${within('p.created_at', f)} ORDER BY p.patient_number LIMIT ${MOST + 1}`.execute(clinicDb(user.schema));
  const out = rows.map(
    (r): Row => ({
      patient_number: r.patient_number,
      full_name: r.full_name,
      sex: r.sex && r.sex !== 'UNKNOWN' ? SEX[r.sex] : '',
      age: ageText(r) ?? '',
      phone: r.phone ? showPhone(r.phone) : '',
      registered: r.registered,
      is_new: r.is_new ? 'Yes' : 'No',
      visits: r.visits,
      last_visit: r.last_visit,
      billed: r.billed,
    }),
  );
  return {
    columns: [
      { key: 'patient_number', label: 'Patient number' },
      { key: 'full_name', label: 'Patient' },
      { key: 'sex', label: 'Sex' },
      { key: 'age', label: 'Age' },
      { key: 'phone', label: 'Phone' },
      { key: 'registered', label: 'Added', as: 'day' },
      { key: 'is_new', label: 'New' },
      n('visits', 'Bookings'),
      { key: 'last_visit', label: 'Last booking', as: 'day' },
      m('billed', 'Billed'),
    ],
    rows: out,
    summary: [
      { label: 'Patients', value: String(out.length) },
      { label: 'New', value: String(out.filter((r) => r.is_new === 'Yes').length) },
      { label: 'Bookings', value: count(out, 'visits') },
      { label: 'Billed', value: total(out, 'billed'), as: 'money' },
    ],
  };
}

const BUILD: Record<ReportKind, (user: ClinicUser, f: Filter) => Promise<Built>> = { money, bills, bookings, doctors, income, sessions, patients };

/** The role is checked here too, so no screen, print or file can reach past it. */
export async function buildReport(user: ClinicUser, kind: ReportKind, f: Filter, how: 'screen' | 'csv' | 'xlsx' | 'print'): Promise<Report> {
  if (!reportsFor(user.role).includes(kind)) throw new UserError('You cannot see this report.');
  const r = await BUILD[kind](user, f);
  if (how !== 'screen') await noteMoney(clinicDb(user.schema), user, 'report.exported', 'report', null, { kind, from: f.from, to: f.to, how });
  return { kind, from: f.from, to: f.to, ...r, rows: r.rows.slice(0, MOST), cut: r.rows.length > MOST };
}
