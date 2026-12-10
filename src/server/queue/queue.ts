import 'server-only';
import { type Kysely, sql } from 'kysely';
import { canGo, SESSION_MOVES, waitRange } from '@/lib/queue';
import { showDay, today } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicContext } from '../context';
import { clinicDb, type Database } from '../db';
import type { QueueState } from '../db/clinic-types';
import { UserError } from '../errors';
import { announce, announceTurns } from '../sms/outbox';
import { followLink } from './links';

const STALE = 'Someone else just changed the queue. Look again and try once more.';

/** Kept forever, and told to open screens when the transaction commits. */
export async function record(
  tx: Kysely<Database>,
  ctx: ClinicContext,
  e: { sessionId: string; type: string; entryId?: string; appointmentId?: string; payload?: Record<string, unknown> },
): Promise<string> {
  const row = await tx
    .insertInto('queue_events')
    .values({
      session_id: e.sessionId,
      queue_entry_id: e.entryId ?? null,
      appointment_id: e.appointmentId ?? null,
      event_type: e.type,
      actor_id: ctx.userId,
      payload: JSON.stringify(e.payload ?? {}),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await sql`SELECT pg_notify('queue_changed', ${e.sessionId})`.execute(tx);
  return row.id;
}

async function lockSession(tx: Kysely<Database>, id: string) {
  const s = await tx.selectFrom('consultation_sessions').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  if (!s) throw new UserError('This session could not be found.');
  return s;
}

/** The queue row is found first only to learn its session; the session is always locked before it. */
export async function lockEntry(tx: Kysely<Database>, where: { id?: string; appointmentId?: string }) {
  const find = () => {
    const q = tx.selectFrom('queue_entries as q').innerJoin('appointments as a', 'a.id', 'q.appointment_id').selectAll('q').select('a.status as booking');
    return where.id ? q.where('q.id', '=', where.id) : q.where('q.appointment_id', '=', where.appointmentId ?? '');
  };
  const first = await find().executeTakeFirst();
  if (!first) throw new UserError('This patient could not be found in the queue.');
  const session = await lockSession(tx, first.session_id);
  const entry = await find().forUpdate('q').executeTakeFirstOrThrow();
  if (entry.booking !== 'CONFIRMED') throw new UserError('This booking was cancelled or moved.');
  return { entry, session };
}

export async function change(
  tx: Kysely<Database>,
  entry: { id: string; state: QueueState; version: number },
  to: QueueState,
  extra: Partial<Record<'checked_in_at' | 'called_at' | 'service_started_at' | 'finished_at' | 'skipped_at' | 'held_at', Date>> & {
    skip_reason?: string;
    hold_reason?: string | null;
  } = {},
) {
  if (!canGo(entry.state, to)) throw new UserError(STALE);
  const done = await tx
    .updateTable('queue_entries')
    .set({ state: to, ...extra, updated_at: new Date(), version: sql`version + 1` })
    .where('id', '=', entry.id)
    .where('version', '=', entry.version)
    .executeTakeFirst();
  if (done.numUpdatedRows === 0n) throw new UserError(STALE);
}

/** SMS is a courtesy: if it fails, the queue still moves. */
async function tellNext(ctx: ClinicContext, sessionId: string) {
  await announceTurns(ctx, sessionId).catch((error) => console.error('Turn messages failed', error instanceof Error ? error.message : error));
}

export async function checkIn(ctx: ClinicContext, appointmentId: string) {
  await clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const { entry, session } = await lockEntry(tx, { appointmentId });
      if (entry.state === 'WAITING') return;
      if (session.status === 'CLOSED' || session.status === 'CANCELLED') throw new UserError('This session has ended.');
      if (session.local_date !== today()) throw new UserError(`This booking is for ${showDay(session.local_date)}.`);
      if (entry.state !== 'RESERVED') throw new UserError('This patient is already in the queue.');
      const p = await tx
        .selectFrom('appointments as a')
        .innerJoin('patients as p', 'p.id', 'a.patient_id')
        .select('p.status')
        .where('a.id', '=', appointmentId)
        .executeTakeFirst();
      if (p?.status !== 'ACTIVE') throw new UserError('This patient’s record is closed. Open it again first.');
      await change(tx, entry, 'WAITING', { checked_in_at: new Date() });
      await record(tx, ctx, { sessionId: session.id, type: 'CHECKED_IN', entryId: entry.id, appointmentId });
    });
}

export async function callNext(ctx: ClinicContext, sessionId: string) {
  await clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const s = await lockSession(tx, sessionId);
      if (s.status !== 'OPEN') throw new UserError('Open the session first.');
      const busy = await tx
        .selectFrom('queue_entries')
        .select('id')
        .where('session_id', '=', sessionId)
        .where('state', 'in', ['CALLED', 'IN_SERVICE'])
        .executeTakeFirst();
      if (busy) throw new UserError(STALE);
      const next = await tx
        .selectFrom('queue_entries as q')
        .innerJoin('appointments as a', 'a.id', 'q.appointment_id')
        .select(['q.id', 'q.state', 'q.version', 'q.appointment_id'])
        .where('q.session_id', '=', sessionId)
        .where('q.state', '=', 'WAITING')
        .where('a.status', '=', 'CONFIRMED')
        .orderBy('q.queue_number')
        .limit(1)
        .forUpdate('q')
        .executeTakeFirst();
      if (!next) throw new UserError('Nobody is waiting.');
      await change(tx, next, 'CALLED', { called_at: new Date() });
      await record(tx, ctx, { sessionId, type: 'CALLED', entryId: next.id, appointmentId: next.appointment_id });
    });
  await tellNext(ctx, sessionId);
}

export type EntryMove = 'recall' | 'start' | 'finish' | 'hold' | 'skip' | 'restore';
const MOVES: Record<EntryMove, { to: QueueState; type: string; open?: boolean }> = {
  recall: { to: 'CALLED', type: 'RECALLED', open: true },
  start: { to: 'IN_SERVICE', type: 'STARTED', open: true },
  finish: { to: 'COMPLETED', type: 'FINISHED' },
  hold: { to: 'HELD', type: 'HELD' },
  skip: { to: 'SKIPPED', type: 'SKIPPED' },
  restore: { to: 'WAITING', type: 'RESTORED' },
};

export async function moveEntry(ctx: ClinicContext, entryId: string, move: EntryMove, reason?: string) {
  const { to, type, open } = MOVES[move];
  const sessionId = await clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const { entry, session } = await lockEntry(tx, { id: entryId });
      if (open && session.status !== 'OPEN') throw new UserError('The session is not open.');
      if (session.status === 'CLOSED' || session.status === 'CANCELLED') throw new UserError('This session has ended.');
      if (move === 'recall' && entry.state !== 'CALLED') throw new UserError(STALE);
      const now = new Date();
      const stamp = {
        recall: { called_at: now },
        start: { service_started_at: now },
        finish: { finished_at: now },
        hold: { held_at: now, hold_reason: reason ?? null },
        skip: { skipped_at: now, skip_reason: reason ?? 'Not here' },
        restore: {},
      }[move];
      await change(tx, entry, to, stamp);
      await record(tx, ctx, { sessionId: session.id, type, entryId, appointmentId: entry.appointment_id, payload: reason ? { reason } : {} });
      return session.id;
    });
  if (move === 'finish' || move === 'skip' || move === 'hold') await tellNext(ctx, sessionId);
}

export async function moveSession(ctx: ClinicContext, id: string, move: 'open' | 'pause' | 'delay', extra: { reason?: string; hint?: string } = {}) {
  await clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const s = await lockSession(tx, id);
      const rule = SESSION_MOVES[move];
      if (!rule.from.includes(s.status)) throw new UserError(s.status === 'CLOSED' ? 'This session has ended and cannot be opened again.' : STALE);
      if (s.local_date !== today()) throw new UserError(`This session is on ${showDay(s.local_date)}.`);
      await tx
        .updateTable('consultation_sessions')
        .set({ status: rule.to, updated_by: ctx.userId, updated_at: new Date(), version: sql`version + 1` })
        .where('id', '=', id)
        .execute();
      const event = await record(tx, ctx, { sessionId: id, type: `SESSION_${rule.to}`, payload: extra });
      await audit(
        { actorId: ctx.userId ?? undefined, tenantId: ctx.tenantId, action: `session.${move}`, targetType: 'session', targetId: id, metadata: extra },
        tx,
      );
      if (move === 'delay') {
        const people = await tx
          .selectFrom('appointments as a')
          .innerJoin('queue_entries as q', 'q.appointment_id', 'a.id')
          .select('a.id')
          .where('a.session_id', '=', id)
          .where('a.status', '=', 'CONFIRMED')
          .where('q.state', 'in', ['RESERVED', 'WAITING', 'CALLED', 'HELD'])
          .execute();
        for (const p of people)
          await announce(tx, ctx, {
            appointmentId: p.id,
            event: 'SESSION_DELAY',
            key: `DELAY:${p.id}:${event}`,
            hint: [extra.reason, extra.hint].filter(Boolean).join(', '),
          });
      }
    });
}

/** Ends the session. Anyone not seen is marked as did not come. */
export async function endSession(tx: Kysely<Database>, ctx: ClinicContext, id: string, payload: Record<string, unknown>) {
  const missed = await tx
    .updateTable('queue_entries')
    .set({ state: 'NO_SHOW', no_show_at: new Date(), updated_at: new Date(), version: sql`version + 1` })
    .where('session_id', '=', id)
    .where('state', 'in', ['RESERVED', 'WAITING', 'HELD', 'SKIPPED'])
    .returning('id')
    .execute();
  await tx
    .updateTable('consultation_sessions')
    .set({ status: 'CLOSED', updated_by: ctx.userId, updated_at: new Date(), version: sql`version + 1` })
    .where('id', '=', id)
    .execute();
  await record(tx, ctx, { sessionId: id, type: 'SESSION_CLOSED', payload: { ...payload, missed: missed.length } });
  return missed.length;
}

export async function closeSession(ctx: ClinicContext, id: string) {
  await clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const s = await lockSession(tx, id);
      if (!SESSION_MOVES.close.from.includes(s.status)) throw new UserError(STALE);
      const busy = await tx
        .selectFrom('queue_entries')
        .select('id')
        .where('session_id', '=', id)
        .where('state', 'in', ['CALLED', 'IN_SERVICE'])
        .executeTakeFirst();
      if (busy) throw new UserError('Finish with the current patient first.');
      const missed = await endSession(tx, ctx, id, {});
      await audit(
        { actorId: ctx.userId ?? undefined, tenantId: ctx.tenantId, action: 'session.close', targetType: 'session', targetId: id, metadata: { missed } },
        tx,
      );
    });
}

export async function board(schema: string, sessionId: string) {
  const entries = await clinicDb(schema)
    .selectFrom('queue_entries as q')
    .innerJoin('appointments as a', 'a.id', 'q.appointment_id')
    .innerJoin('patients as p', 'p.id', 'a.patient_id')
    .select([
      'q.id',
      'q.appointment_id',
      'q.queue_number',
      'q.state',
      'q.checked_in_at',
      'q.skip_reason',
      'q.hold_reason',
      'p.id as patient_id',
      'p.full_name',
      'p.patient_number',
    ])
    .where('q.session_id', '=', sessionId)
    .where('a.status', '=', 'CONFIRMED')
    .orderBy('q.queue_number')
    .execute();
  const of = (...s: QueueState[]) => entries.filter((e) => s.includes(e.state));
  return {
    now: of('CALLED', 'IN_SERVICE')[0] ?? null,
    waiting: of('WAITING'),
    expected: of('RESERVED'),
    aside: of('HELD', 'SKIPPED'),
    done: of('COMPLETED', 'NO_SHOW'),
    seen: of('COMPLETED').length,
    total: entries.length,
  };
}
export type Board = Awaited<ReturnType<typeof board>>;

/** What a patient sees: numbers and times only, never a name. */
export async function track(token: string) {
  const at = await followLink(token);
  if (!at) return null;
  const c = clinicDb(at.schema);
  const me = await c
    .selectFrom('appointments as a')
    .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .innerJoin('queue_entries as q', 'q.appointment_id', 'a.id')
    .select([
      'a.queue_number',
      'a.status',
      'q.state',
      's.local_date',
      's.start_at',
      's.end_at',
      's.status as session',
      's.expected_duration_minutes',
      'd.display_name',
    ])
    .where('a.id', '=', at.appointmentId)
    .executeTakeFirst();
  if (me?.status !== 'CONFIRMED') return null;
  const now = await c
    .selectFrom('queue_entries')
    .select('queue_number')
    .where('session_id', '=', at.sessionId)
    .where('state', 'in', ['CALLED', 'IN_SERVICE'])
    .executeTakeFirst();
  const ahead = (
    await c
      .selectFrom('queue_entries')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('session_id', '=', at.sessionId)
      .where('state', '=', 'WAITING')
      .where('queue_number', '<', me.queue_number)
      .executeTakeFirstOrThrow()
  ).n;
  const waiting = me.state === 'WAITING';
  return {
    sessionId: at.sessionId,
    clinicName: at.clinicName,
    doctor: me.display_name,
    date: me.local_date,
    startAt: me.start_at,
    endAt: me.end_at,
    session: me.session,
    number: me.queue_number,
    state: me.state,
    serving: now?.queue_number ?? null,
    ahead: waiting ? ahead : null,
    wait: waiting ? waitRange({ status: me.session, ahead, minutesEach: me.expected_duration_minutes, busy: Boolean(now) }) : null,
  };
}
export type Tracking = NonNullable<Awaited<ReturnType<typeof track>>>;
