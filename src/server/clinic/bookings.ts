import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { booking, move } from '@/lib/clinic-validation';
import { today } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database } from '../db';
import type { BookingSource, BookingStatus } from '../db/clinic-types';
import { UserError } from '../errors';
import { announce, withdraw } from '../sms/outbox';

export const PAGE = 25;
export const queueLabel = (n: number) => String(n).padStart(3, '0');
export type BookingFilter = {
  from?: string;
  to?: string;
  doctorId?: string;
  sessionId?: string;
  patientId?: string;
  status?: BookingStatus;
  source?: BookingSource;
  q?: string;
  page?: number;
  all?: boolean;
};

const rows = (schema: string) =>
  clinicDb(schema)
    .selectFrom('appointments as a')
    .innerJoin('patients as p', 'p.id', 'a.patient_id')
    .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .leftJoin('queue_entries as q', 'q.appointment_id', 'a.id');

export async function listBookings(user: ClinicUser, f: BookingFilter) {
  let q = rows(user.schema);
  if (f.from) q = q.where('s.local_date', '>=', f.from);
  if (f.to) q = q.where('s.local_date', '<=', f.to);
  if (f.doctorId) q = q.where('s.doctor_id', '=', f.doctorId);
  if (f.sessionId) q = q.where('a.session_id', '=', f.sessionId);
  if (f.patientId) q = q.where('a.patient_id', '=', f.patientId);
  if (f.status) q = q.where('a.status', '=', f.status);
  if (f.source) q = q.where('a.booking_source', '=', f.source);
  const text = f.q?.trim().toLowerCase();
  if (text) {
    const like = `%${text.replace(/[%_\\]/g, '\\$&')}%`;
    q = q.where((eb) =>
      eb.or([eb(sql`lower(p.full_name)`, 'like', like), eb(sql`lower(p.patient_number)`, 'like', like), eb(sql`lower(a.booking_reference)`, 'like', like)]),
    );
  }
  const total = (await q.select(sql<number>`count(*)::int`.as('n')).executeTakeFirstOrThrow()).n;
  const page = Math.max(1, f.page ?? 1);
  const items = await q
    .select([
      'a.id',
      'a.booking_reference',
      'a.queue_number',
      'a.status',
      'a.booking_source',
      'a.patient_id',
      'p.full_name',
      'p.patient_number',
      's.id as session_id',
      's.local_date',
      's.start_at',
      's.end_at',
      'd.display_name',
      'q.state',
    ])
    // Across all days, what is coming is what people look for: upcoming first, then the past, newest first.
    .$if(!f.from && !f.to && !f.patientId, (q) =>
      q.orderBy(sql`s.local_date < ${today()}`).orderBy(sql`CASE WHEN s.local_date >= ${today()} THEN s.local_date END`),
    )
    .orderBy('s.local_date', f.patientId || (!f.from && !f.to) ? 'desc' : 'asc')
    .orderBy('s.start_at')
    .orderBy('a.queue_number')
    .limit(f.all ? 500 : PAGE)
    .offset(f.all ? 0 : (page - 1) * PAGE)
    .execute();
  return { items, total, page };
}

export async function getBooking(user: ClinicUser, id: string) {
  const b = await rows(user.schema)
    .selectAll('a')
    .select([
      'p.full_name',
      'p.patient_number',
      'p.status as patient_status',
      's.local_date',
      's.start_at',
      's.end_at',
      's.location',
      's.doctor_id',
      's.status as session_status',
      'd.display_name',
      'd.specialization_name',
      'q.state',
      'q.checked_in_at',
    ])
    .where('a.id', '=', id)
    .executeTakeFirst();
  if (!b) return null;
  const next =
    b.status === 'RESCHEDULED'
      ? await clinicDb(user.schema).selectFrom('appointments').select('id').where('rescheduled_from_id', '=', id).executeTakeFirst()
      : undefined;
  return { ...b, movedTo: next?.id ?? null };
}

/** Ends the queue place, waiting messages and tracking links of a booking that is no longer going ahead. */
export async function closeBooking(tx: Kysely<Database>, id: string) {
  await withdraw(tx, id);
  const left = await tx
    .updateTable('queue_entries')
    .set({ state: 'INVALIDATED', updated_at: new Date(), version: sql`version + 1` })
    .where('appointment_id', '=', id)
    .where('state', 'not in', ['COMPLETED', 'INVALIDATED'])
    .returning('session_id')
    .execute();
  for (const l of left) await sql`SELECT pg_notify('queue_changed', ${l.session_id})`.execute(tx);
  const links = await tx
    .updateTable('appointment_tracking_tokens')
    .set({ revoked_at: new Date() })
    .where('appointment_id', '=', id)
    .where('revoked_at', 'is', null)
    .returning('token_hash')
    .execute();
  if (links.length)
    await tx
      .withSchema('platform')
      .updateTable('tracking_tokens')
      .set({ revoked_at: new Date() })
      .where(
        'token_hash',
        'in',
        links.map((l) => l.token_hash),
      )
      .execute();
}

async function lockSession(tx: Kysely<Database>, id: string) {
  const s = await tx.selectFrom('consultation_sessions').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  if (!s) throw new UserError('This session could not be found.');
  return s;
}

/** The session row must already be locked, so places and numbers cannot be given twice. */
async function place(
  tx: Kysely<Database>,
  user: ClinicUser,
  s: Awaited<ReturnType<typeof lockSession>>,
  b: { patientId: string; source: BookingSource; notes: string | null; from?: string; reason?: string | null },
) {
  if (!['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED'].includes(s.status) || s.end_at <= new Date())
    throw new UserError('This session is no longer taking bookings. Choose another.');
  const d = await tx.selectFrom('doctors').select('status').where('id', '=', s.doctor_id).executeTakeFirst();
  if (d?.status !== 'ACTIVE') throw new UserError('This doctor is not taking bookings.');
  const p = await tx.selectFrom('patients').select('status').where('id', '=', b.patientId).forShare().executeTakeFirst();
  if (!p) throw new UserError('This patient could not be found.');
  if (p.status !== 'ACTIVE') throw new UserError('This patient’s record is closed. Open it again first.');
  const booked = await tx.selectFrom('appointments').select('patient_id').where('session_id', '=', s.id).where('status', '=', 'CONFIRMED').execute();
  if (booked.some((x) => x.patient_id === b.patientId)) throw new UserError('This patient is already booked in this session.');
  if (booked.length >= s.capacity) throw new UserError('This session is full. Choose another.');
  await tx
    .updateTable('consultation_sessions')
    .set({ next_queue_number: s.next_queue_number + 1 })
    .where('id', '=', s.id)
    .execute();
  const seq = await tx
    .updateTable('appointment_reg_seq')
    .set({ value: sql`value + 1` })
    .where('name', '=', 'appointment')
    .returning('value')
    .executeTakeFirstOrThrow();
  const id = randomUUID();
  await tx
    .insertInto('appointments')
    .values({
      id,
      booking_reference: `APT-${String(seq.value).padStart(6, '0')}`,
      patient_id: b.patientId,
      session_id: s.id,
      queue_number: s.next_queue_number,
      booking_source: b.source,
      internal_notes: b.notes,
      rescheduled_from_id: b.from ?? null,
      reschedule_reason: b.reason ?? null,
      created_by: user.userId,
      updated_by: user.userId,
    })
    .execute();
  await tx.insertInto('queue_entries').values({ id: randomUUID(), appointment_id: id, session_id: s.id, queue_number: s.next_queue_number }).execute();
  await sql`SELECT pg_notify('queue_changed', ${s.id})`.execute(tx);
  return id;
}

const fingerprint = (...parts: (string | null)[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** A double tap sends the same key, and gets the first booking back instead of a second one. */
async function once(tx: Kysely<Database>, user: ClinicUser, key: string, hash: string, work: () => Promise<string>): Promise<string> {
  await sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(tx);
  const seen = await tx.selectFrom('appointment_idempotency').select(['appointment_id', 'payload_hash']).where('idempotency_key', '=', key).executeTakeFirst();
  if (seen) {
    if (seen.payload_hash !== hash) throw new UserError('This form was already sent with other details. Start again.');
    return seen.appointment_id;
  }
  const id = await work();
  await tx.insertInto('appointment_idempotency').values({ idempotency_key: key, payload_hash: hash, appointment_id: id, actor_id: user.userId }).execute();
  return id;
}

export async function createBooking(user: ClinicUser, input: z.infer<typeof booking>): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute((tx) =>
      once(tx, user, input.key, fingerprint(input.patientId, input.sessionId, input.source, input.notes), async () => {
        const id = await place(tx, user, await lockSession(tx, input.sessionId), { patientId: input.patientId, source: input.source, notes: input.notes });
        await announce(tx, user, { appointmentId: id, event: 'BOOKING_CONFIRMATION', key: `BOOKED:${id}` });
        await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'booking.created', targetType: 'booking', targetId: id }, tx);
        return id;
      }),
    );
}

async function lockOpen(tx: Kysely<Database>, id: string, what: 'cancelled' | 'moved') {
  const b = await tx.selectFrom('appointments').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  if (!b) throw new UserError('This booking could not be found.');
  if (b.status !== 'CONFIRMED') throw new UserError('This booking was already cancelled or moved.');
  const q = await tx.selectFrom('queue_entries').select('checked_in_at').where('appointment_id', '=', id).executeTakeFirst();
  if (q?.checked_in_at) throw new UserError(`This patient has arrived, so the booking can no longer be ${what}.`);
  return b;
}

export async function cancelBooking(user: ClinicUser, id: string, reason: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      // Session first, then booking: the same order as cancelling a whole session, so they cannot deadlock.
      const at = await tx.selectFrom('appointments').select('session_id').where('id', '=', id).executeTakeFirst();
      if (at) await lockSession(tx, at.session_id);
      await lockOpen(tx, id, 'cancelled');
      const now = new Date();
      await tx
        .updateTable('appointments')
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
      await closeBooking(tx, id);
      await announce(tx, user, { appointmentId: id, event: 'CANCELLATION', key: `CANCELLED:${id}` });
      await audit(
        { actorId: user.userId, tenantId: user.tenantId, action: 'booking.cancelled', targetType: 'booking', targetId: id, metadata: { reason } },
        tx,
      );
    });
}

export async function moveBooking(user: ClinicUser, input: z.infer<typeof move>): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute((tx) =>
      once(tx, user, input.key, fingerprint(input.id, input.sessionId), async () => {
        const at = await tx.selectFrom('appointments').select('session_id').where('id', '=', input.id).executeTakeFirst();
        if (!at) throw new UserError('This booking could not be found.');
        if (at.session_id === input.sessionId) throw new UserError('Choose a different session.', 'sessionId');
        for (const s of [at.session_id, input.sessionId].sort()) await lockSession(tx, s);
        const old = await lockOpen(tx, input.id, 'moved');
        await tx
          .updateTable('appointments')
          .set({ status: 'RESCHEDULED', reschedule_reason: input.reason, updated_by: user.userId, updated_at: new Date(), version: sql`version + 1` })
          .where('id', '=', input.id)
          .execute();
        await closeBooking(tx, input.id);
        const id = await place(tx, user, await lockSession(tx, input.sessionId), {
          patientId: old.patient_id,
          source: old.booking_source,
          notes: old.internal_notes,
          from: old.id,
          reason: input.reason,
        });
        await announce(tx, user, { appointmentId: id, event: 'RESCHEDULE', key: `MOVED:${id}` });
        await audit(
          { actorId: user.userId, tenantId: user.tenantId, action: 'booking.moved', targetType: 'booking', targetId: id, metadata: { from: input.id } },
          tx,
        );
        return id;
      }),
    );
}
