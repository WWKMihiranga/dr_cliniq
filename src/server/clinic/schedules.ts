import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import { fitProblem, type schedule, type scheduleResize } from '@/lib/clinic-validation';
import { addDays, overnight, sessionMinutes, showClock, TZ, today, WEEKDAYS } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database, tables } from '../db';
import { UserError } from '../errors';

const MAX_AHEAD = 365;
export type Made = { created: number; clashes: string[]; through: string };

// Dates compare correctly as YYYY-MM-DD text.
export async function listSchedules(user: ClinicUser, doctorId: string) {
  return clinicDb(user.schema)
    .selectFrom('schedule_templates')
    .selectAll()
    .where('doctor_id', '=', doctorId)
    .orderBy('is_active', 'desc')
    .orderBy(sql`(weekday + 6) % 7`)
    .orderBy('local_start_time')
    .execute();
}

/** One statement: dates that overlap another session, or were already made, are left out by the database itself. */
async function makeSessions(tx: Kysely<Database>, user: ClinicUser, templateId: string, horizon: number, extend = false): Promise<Made> {
  const t = tables(user.schema);
  const tpl = await tx.selectFrom('schedule_templates').selectAll().where('id', '=', templateId).executeTakeFirstOrThrow();
  let anchor = today();
  if (extend) {
    const last = await tx
      .selectFrom('consultation_sessions')
      .select((eb) => eb.fn.max('local_date').as('d'))
      .where('schedule_template_id', '=', templateId)
      .where('occurrence_key', 'is not', null)
      .executeTakeFirst();
    if (last?.d && last.d > anchor) anchor = last.d;
  }
  const through = [addDays(anchor, horizon), addDays(today(), MAX_AHEAD), tpl.effective_until ?? '9999-12-31'].sort()[0]!;
  // biome-ignore lint/complexity/useMathMinMax: these are YYYY-MM-DD strings; Math.max would give NaN.
  const from = tpl.effective_from > today() ? tpl.effective_from : today();
  const wanted = await sql<{ d: string }>`
    SELECT to_char(g.d, 'YYYY-MM-DD') AS d
    FROM generate_series(${from}::date::timestamp, ${through}::date::timestamp, interval '1 day') AS g(d)
    WHERE EXTRACT(DOW FROM g.d) = ${tpl.weekday}
      AND ((g.d::date + ${tpl.local_start_time}::time) AT TIME ZONE ${tpl.timezone}) > now()
      AND NOT EXISTS (SELECT 1 FROM ${t('consultation_sessions')} s WHERE s.occurrence_key = ${templateId}::text || ':' || to_char(g.d, 'YYYY-MM-DD'))`.execute(
    tx,
  );
  const dates = wanted.rows.map((r) => r.d);
  if (!dates.length) return { created: 0, clashes: [], through };
  const made = await sql<{ d: string }>`
    INSERT INTO ${t('consultation_sessions')} (id, doctor_id, local_date, start_at, end_at, timezone, capacity, expected_duration_minutes, status, schedule_template_id, occurrence_key, created_by, updated_by)
    SELECT gen_random_uuid(), ${tpl.doctor_id}::uuid, d::date,
           (d::date + ${tpl.local_start_time}::time) AT TIME ZONE ${tpl.timezone},
           (d::date + ${overnight(tpl.local_start_time, tpl.local_end_time) ? 1 : 0}::int + ${tpl.local_end_time}::time) AT TIME ZONE ${tpl.timezone},
           ${tpl.timezone}, ${tpl.default_capacity}::int, ${tpl.expected_duration_minutes}::int, 'SCHEDULED',
           ${templateId}::uuid, ${templateId}::text || ':' || d, ${user.userId}::uuid, ${user.userId}::uuid
    FROM unnest(${dates}::text[]) AS d
    ON CONFLICT DO NOTHING
    RETURNING to_char(local_date, 'YYYY-MM-DD') AS d`.execute(tx);
  const got = new Set(made.rows.map((r) => r.d));
  return { created: got.size, clashes: dates.filter((d) => !got.has(d)), through };
}

const WEEK = 7 * 1440;
/** A weekly schedule as minutes from Sunday midnight; one past Saturday midnight runs on into Sunday. */
function weekSpan(day: number, start: string, end: string): [number, number] {
  const from = day * 1440 + Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  return [from, from + sessionMinutes(start, end)];
}
function clash(a: [number, number], b: [number, number]) {
  return [-WEEK, 0, WEEK].some((shift) => a[0] < b[1] + shift && b[0] + shift < a[1]);
}

async function assertFree(
  tx: Kysely<Database>,
  doctorId: string,
  day: number,
  start: string,
  end: string,
  opts: { except?: string; activeOnly?: boolean } = {},
) {
  let query = tx
    .selectFrom('schedule_templates')
    .select(['id', 'weekday', 'is_active', 'local_start_time', 'local_end_time'])
    .where('doctor_id', '=', doctorId);
  if (opts.except) query = query.where('id', '<>', opts.except);
  const wanted = weekSpan(day, start, end);
  for (const row of await query.execute()) {
    const [s, e] = [row.local_start_time.slice(0, 5), row.local_end_time.slice(0, 5)];
    const same = row.weekday === day && s === start && e === end;
    if (same && !row.is_active && !opts.activeOnly)
      throw new UserError(`${WEEKDAYS[day]} ${showClock(s)} to ${showClock(e)} is already here but stopped. Start it again instead.`);
    if (row.is_active && clash(wanted, weekSpan(row.weekday, s, e)))
      throw new UserError(
        `${WEEKDAYS[day]} clashes with ${row.weekday === day ? '' : `${WEEKDAYS[row.weekday]} `}${showClock(s)} to ${showClock(e)}, which is already here.`,
      );
  }
}

async function lockDoctor(tx: Kysely<Database>, doctorId: string) {
  const d = await tx.selectFrom('doctors').select('status').where('id', '=', doctorId).forUpdate().executeTakeFirst();
  if (d?.status !== 'ACTIVE') throw new UserError('Turn this doctor on first.');
}

export async function createSchedule(user: ClinicUser, input: z.infer<typeof schedule>): Promise<Made> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await lockDoctor(tx, input.doctorId);
      const total: Made = { created: 0, clashes: [], through: '' };
      for (const day of new Set(input.days)) {
        await assertFree(tx, input.doctorId, day, input.startTime, input.endTime);
        const id = randomUUID();
        await tx
          .insertInto('schedule_templates')
          .values({
            id,
            doctor_id: input.doctorId,
            weekday: day,
            local_start_time: input.startTime,
            local_end_time: input.endTime,
            effective_from: input.from,
            effective_until: input.until ?? null,
            default_capacity: input.capacity,
            expected_duration_minutes: input.minutesEach,
            timezone: TZ,
            created_by: user.userId,
            updated_by: user.userId,
          })
          .execute();
        const made = await makeSessions(tx, user, id, input.horizon);
        total.created += made.created;
        total.clashes.push(...made.clashes);
        total.through = made.through;
      }
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'schedule.created',
          targetType: 'doctor',
          targetId: input.doctorId,
          metadata: { days: input.days, sessions: total.created },
        },
        tx,
      );
      total.clashes.sort();
      return total;
    });
}

/** Cancels empty upcoming sessions. Sessions with patients stay, so nobody is dropped without notice. */
export async function stopSchedule(user: ClinicUser, id: string, reason: string) {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const tpl = await tx
        .updateTable('schedule_templates')
        .set({ is_active: false, updated_by: user.userId, updated_at: new Date() })
        .where('id', '=', id)
        .where('is_active', '=', true)
        .returning('doctor_id')
        .executeTakeFirst();
      if (!tpl) throw new UserError('This schedule is already stopped.');
      const upcoming = await tx
        .selectFrom('consultation_sessions')
        .select(['id', 'local_date'])
        .where('schedule_template_id', '=', id)
        .where('status', '=', 'SCHEDULED')
        .where('start_at', '>', new Date())
        .orderBy('id')
        .forUpdate()
        .execute();
      const busy = upcoming.length
        ? await tx
            .selectFrom('appointments')
            .select('session_id')
            .distinct()
            .where(
              'session_id',
              'in',
              upcoming.map((u) => u.id),
            )
            .where('status', '=', 'CONFIRMED')
            .execute()
        : [];
      const keep = new Set(busy.map((b) => b.session_id));
      const drop = upcoming.filter((u) => !keep.has(u.id)).map((u) => u.id);
      if (drop.length) {
        await tx
          .updateTable('consultation_sessions')
          .set({
            status: 'CANCELLED',
            cancellation_reason: `Weekly schedule stopped: ${reason}`,
            cancelled_at: new Date(),
            cancelled_by: user.userId,
            updated_by: user.userId,
            updated_at: new Date(),
            occurrence_key: null,
            version: sql`version + 1`,
          })
          .where('id', 'in', drop)
          .execute();
      }
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'schedule.stopped',
          targetType: 'schedule',
          targetId: id,
          metadata: { reason, cancelled: drop.length, kept: keep.size },
        },
        tx,
      );
      return {
        cancelled: drop.length,
        kept: upcoming
          .filter((u) => keep.has(u.id))
          .map((u) => u.local_date)
          .sort(),
      };
    });
}

export async function startSchedule(user: ClinicUser, id: string): Promise<Made> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const tpl = await tx.selectFrom('schedule_templates').selectAll().where('id', '=', id).executeTakeFirst();
      if (!tpl || tpl.is_active) throw new UserError('This schedule is already running.');
      await lockDoctor(tx, tpl.doctor_id);
      await assertFree(tx, tpl.doctor_id, tpl.weekday, tpl.local_start_time.slice(0, 5), tpl.local_end_time.slice(0, 5), { except: id, activeOnly: true });
      await tx.updateTable('schedule_templates').set({ is_active: true, updated_by: user.userId, updated_at: new Date() }).where('id', '=', id).execute();
      const made = await makeSessions(tx, user, id, 90);
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'schedule.started',
          targetType: 'schedule',
          targetId: id,
          metadata: { sessions: made.created },
        },
        tx,
      );
      return made;
    });
}

export async function extendSchedule(user: ClinicUser, id: string, horizon: number): Promise<Made> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const tpl = await tx.selectFrom('schedule_templates').select(['is_active', 'doctor_id']).where('id', '=', id).executeTakeFirst();
      if (!tpl?.is_active) throw new UserError('Start this schedule first.');
      await lockDoctor(tx, tpl.doctor_id);
      const made = await makeSessions(tx, user, id, horizon, true);
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'schedule.extended',
          targetType: 'schedule',
          targetId: id,
          metadata: { sessions: made.created },
        },
        tx,
      );
      return made;
    });
}

export async function resizeSchedule(user: ClinicUser, input: z.infer<typeof scheduleResize>) {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const tpl = await tx.selectFrom('schedule_templates').selectAll().where('id', '=', input.id).forUpdate().executeTakeFirst();
      if (!tpl) throw new UserError('This schedule could not be found.');
      const problem = fitProblem(sessionMinutes(tpl.local_start_time, tpl.local_end_time), input.capacity, input.minutesEach);
      if (problem) throw new UserError(problem.message, problem.field);
      await tx
        .updateTable('schedule_templates')
        .set({ default_capacity: input.capacity, expected_duration_minutes: input.minutesEach, updated_by: user.userId, updated_at: new Date() })
        .where('id', '=', input.id)
        .execute();
      const rows = await tx
        .selectFrom('consultation_sessions')
        .select(['id', 'local_date', 'start_at', 'end_at'])
        .where('schedule_template_id', '=', input.id)
        .where('status', '=', 'SCHEDULED')
        .where('start_at', '>', new Date())
        .orderBy('id')
        .forUpdate()
        .execute();
      const counts = rows.length
        ? await tx
            .selectFrom('appointments')
            .select(['session_id', sql<number>`count(*)::int`.as('n')])
            .where(
              'session_id',
              'in',
              rows.map((r) => r.id),
            )
            .where('status', '=', 'CONFIRMED')
            .groupBy('session_id')
            .execute()
        : [];
      const booked = new Map(counts.map((c) => [c.session_id, c.n]));
      const fits = rows.filter(
        (r) =>
          (booked.get(r.id) ?? 0) <= input.capacity && !fitProblem((r.end_at.getTime() - r.start_at.getTime()) / 60_000, input.capacity, input.minutesEach),
      );
      if (fits.length) {
        await tx
          .updateTable('consultation_sessions')
          .set({
            capacity: input.capacity,
            expected_duration_minutes: input.minutesEach,
            updated_by: user.userId,
            updated_at: new Date(),
            version: sql`version + 1`,
          })
          .where(
            'id',
            'in',
            fits.map((f) => f.id),
          )
          .execute();
      }
      const done = new Set(fits.map((f) => f.id));
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'schedule.resized',
          targetType: 'schedule',
          targetId: input.id,
          metadata: { updated: fits.length },
        },
        tx,
      );
      return {
        updated: fits.length,
        skipped: rows
          .filter((r) => !done.has(r.id))
          .map((r) => r.local_date)
          .sort(),
      };
    });
}
