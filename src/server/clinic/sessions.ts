import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { session, sessionEdit } from '@/lib/clinic-validation';
import { addDays, overnight, TZ, today } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database } from '../db';
import type { SessionStatus } from '../db/clinic-types';
import { UserError } from '../errors';
import { announce } from '../sms/outbox';
import { closeBooking } from './bookings';

const MIN_MINUTES = 15;

export type SessionFilter = {
  from?: string;
  to?: string;
  /** Today's sessions, with last night's still running past midnight. */
  today?: boolean;
  doctorId?: string;
  statuses?: SessionStatus[];
  limit?: number;
};

export async function listSessions(user: ClinicUser, f: SessionFilter) {
  let q = clinicDb(user.schema)
    .selectFrom('consultation_sessions as s')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .select((eb) => [
      's.id',
      's.doctor_id',
      's.local_date',
      's.start_at',
      's.end_at',
      's.capacity',
      's.status',
      's.location',
      'd.display_name',
      'd.specialization_name',
      'd.status as doctor_status',
      eb.fn
        .coalesce(
          eb
            .selectFrom('appointments as a')
            .select(sql<number>`count(*)::int`.as('n'))
            .whereRef('a.session_id', '=', 's.id')
            .where('a.status', '=', 'CONFIRMED'),
          sql<number>`0`,
        )
        .as('booked'),
    ])
    .orderBy('s.start_at')
    .orderBy('d.display_name')
    .limit(f.limit ?? 500);
  if (f.from) q = q.where('s.local_date', '>=', f.from);
  if (f.to) q = q.where('s.local_date', '<=', f.to);
  if (f.today)
    q = q.where((eb) => eb.or([eb('s.local_date', '=', today()), eb.and([eb('s.local_date', '=', addDays(today(), -1)), eb('s.end_at', '>', new Date())])]));
  if (f.doctorId) q = q.where('s.doctor_id', '=', f.doctorId);
  if (f.statuses) q = q.where('s.status', 'in', f.statuses);
  return q.execute();
}
export type SessionRow = Awaited<ReturnType<typeof listSessions>>[number];

/** Sessions that can still take a booking, soonest first. */
export async function bookableSessions(user: ClinicUser, opts: { doctorId?: string; from: string; to?: string; except?: string }) {
  const rows = await listSessions(user, {
    from: opts.from,
    to: opts.to,
    doctorId: opts.doctorId,
    statuses: ['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED'],
    limit: 120,
  });
  const now = new Date();
  return rows.filter((r) => r.end_at > now && r.doctor_status === 'ACTIVE' && r.id !== opts.except);
}

export async function getSession(user: ClinicUser, id: string) {
  return clinicDb(user.schema)
    .selectFrom('consultation_sessions as s')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .selectAll('s')
    .select((eb) => [
      'd.display_name',
      'd.specialization_name',
      eb.fn
        .coalesce(
          eb
            .selectFrom('appointments as a')
            .select(sql<number>`count(*)::int`.as('n'))
            .whereRef('a.session_id', '=', 's.id')
            .where('a.status', '=', 'CONFIRMED'),
          sql<number>`0`,
        )
        .as('booked'),
    ])
    .where('s.id', '=', id)
    .executeTakeFirst();
}

/** An end time at or before the start is on the next day, as 8 pm to 1 am. */
async function bounds(tx: Kysely<Database>, date: string, start: string, end: string) {
  const endDate = overnight(start, end) ? addDays(date, 1) : date;
  const { rows } = await sql<{
    start_at: Date;
    end_at: Date;
  }>`SELECT (${date}::date + ${start}::time) AT TIME ZONE ${TZ} AS start_at, (${endDate}::date + ${end}::time) AT TIME ZONE ${TZ} AS end_at`.execute(tx);
  const b = rows[0]!;
  if (b.end_at <= new Date()) throw new UserError('This time has already passed', 'date');
  if (b.end_at.getTime() - b.start_at.getTime() < MIN_MINUTES * 60_000) throw new UserError(`Make it at least ${MIN_MINUTES} minutes long`, 'endTime');
  return b;
}

function rethrowClash(error: unknown): never {
  if ((error as { code?: string }).code === '23P01') throw new UserError('This doctor already has a session at that time', 'startTime');
  throw error;
}

export async function createSession(user: ClinicUser, input: z.infer<typeof session>): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const d = await tx.selectFrom('doctors').select('status').where('id', '=', input.doctorId).forShare().executeTakeFirst();
      if (d?.status !== 'ACTIVE') throw new UserError('Choose a doctor who is on', 'doctorId');
      const at = await bounds(tx, input.date, input.startTime, input.endTime);
      const id = randomUUID();
      await tx
        .insertInto('consultation_sessions')
        .values({
          id,
          doctor_id: input.doctorId,
          local_date: input.date,
          ...at,
          timezone: TZ,
          capacity: input.capacity,
          expected_duration_minutes: input.minutesEach,
          location: input.location,
          internal_notes: input.notes,
          created_by: user.userId,
          updated_by: user.userId,
        })
        .execute();
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'session.created', targetType: 'session', targetId: id }, tx);
      return id;
    })
    .catch(rethrowClash);
}

/** Only sessions that have not started can change. */
async function lockFuture(tx: Kysely<Database>, id: string) {
  const s = await tx.selectFrom('consultation_sessions').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  if (!s) throw new UserError('This session could not be found.');
  if (s.status !== 'SCHEDULED' || s.start_at <= new Date()) throw new UserError('This session has started or ended, so it can no longer be changed here.');
  const booked = await tx.selectFrom('appointments').select('id').where('session_id', '=', id).where('status', '=', 'CONFIRMED').execute();
  return { s, booked };
}

export async function updateSession(user: ClinicUser, input: z.infer<typeof sessionEdit>) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const { s, booked } = await lockFuture(tx, input.id);
      if (s.version !== input.version) throw new UserError('Someone else changed this session. Reload the page and try again.');
      if (input.capacity < booked.length) throw new UserError(`${booked.length} patients are already booked`, 'capacity');
      const at = await bounds(tx, input.date, input.startTime, input.endTime);
      const moved = at.start_at.getTime() !== s.start_at.getTime() || at.end_at.getTime() !== s.end_at.getTime();
      if (moved && booked.length && !input.told)
        throw new UserError(
          `${booked.length} patient${booked.length === 1 ? ' is' : 's are'} booked for the old time. Tick the box to say you will tell them.`,
          'told',
        );
      await tx
        .updateTable('consultation_sessions')
        .set({
          local_date: input.date,
          ...at,
          capacity: input.capacity,
          expected_duration_minutes: input.minutesEach,
          location: input.location,
          internal_notes: input.notes,
          updated_by: user.userId,
          updated_at: new Date(),
          version: sql`version + 1`,
        })
        .where('id', '=', input.id)
        .execute();
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'session.updated',
          targetType: 'session',
          targetId: input.id,
          metadata: { moved, booked: booked.length },
        },
        tx,
      );
    })
    .catch(rethrowClash);
}

/** Cancels the session and every booking in it together. */
export async function cancelSession(user: ClinicUser, id: string, reason: string): Promise<number> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const { booked } = await lockFuture(tx, id);
      const now = new Date();
      await tx
        .updateTable('consultation_sessions')
        .set({
          status: 'CANCELLED',
          cancellation_reason: reason,
          cancelled_at: now,
          cancelled_by: user.userId,
          updated_by: user.userId,
          updated_at: now,
          version: sql`version + 1`,
        })
        .where('id', '=', id)
        .execute();
      for (const b of booked) {
        await tx
          .updateTable('appointments')
          .set({
            status: 'CANCELLED',
            cancellation_reason: `Session cancelled: ${reason}`,
            cancelled_at: now,
            cancelled_by: user.userId,
            updated_by: user.userId,
            updated_at: now,
            version: sql`version + 1`,
          })
          .where('id', '=', b.id)
          .execute();
        await closeBooking(tx, b.id);
        await announce(tx, user, { appointmentId: b.id, event: 'CANCELLATION', key: `CANCELLED:${b.id}`, sessionReason: reason });
      }
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'session.cancelled',
          targetType: 'session',
          targetId: id,
          metadata: { reason, bookings: booked.length },
        },
        tx,
      );
      return booked.length;
    });
}

/** After a cancellation: the patients no text message reached, with a number to call. */
export async function stillToTell(user: ClinicUser, sessionId: string) {
  return clinicDb(user.schema)
    .selectFrom('appointments as a')
    .innerJoin('patients as p', 'p.id', 'a.patient_id')
    .select((eb) => [
      'a.id',
      'a.queue_number',
      'p.full_name',
      eb
        .selectFrom('patient_contacts as c')
        .select('c.normalized_value')
        .whereRef('c.patient_id', '=', 'p.id')
        .orderBy('c.is_primary', 'desc')
        .limit(1)
        .as('phone'),
    ])
    .where('a.session_id', '=', sessionId)
    .where('a.status', '=', 'CANCELLED')
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('notification_outbox as o')
            .select('o.id')
            .whereRef('o.appointment_id', '=', 'a.id')
            .where('o.event_type', '=', 'CANCELLATION')
            .where('o.status', 'in', ['PENDING', 'SUBMITTED', 'DELIVERED']),
        ),
      ),
    )
    .orderBy('a.queue_number')
    .execute();
}
