import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import { open } from '../auth/crypto';
import { clinicDb, type Database, db } from '../db';
import type { SmsStatus } from '../db/types';
import { accountOf, readGateway } from '../sms/gateway';
import type { Payload } from '../sms/outbox';
import { liveSend, type Outcome, practiceSend } from '../sms/providers';

const LEASE = 90;
const me = `${process.pid}-${randomUUID().slice(0, 8)}`;
type Job = { id: string; tenant_id: string; outbox_id: string; practice: boolean; schema: string };
/** 30s, 1m, 2m, 4m, 8m */
export const backoff = (attempts: number) => Math.min(480, 30 * 2 ** Math.max(0, attempts - 1));

async function claim(limit: number): Promise<Job[]> {
  const rows = await db()
    .updateTable('sms_jobs as j')
    .from('tenants as t')
    .set({ claimed_until: sql<Date>`now() + make_interval(secs => ${LEASE})`, claimed_by: me, updated_at: new Date() })
    .whereRef('t.id', '=', 'j.tenant_id')
    .where('j.id', 'in', (eb) =>
      eb
        .selectFrom('sms_jobs as d')
        .select('d.id')
        .where('d.status', '=', 'PENDING')
        .where('d.next_attempt_at', '<=', sql<Date>`now()`)
        .where((e) => e.or([e('d.claimed_until', 'is', null), e('d.claimed_until', '<', sql<Date>`now()`)]))
        .orderBy('d.next_attempt_at')
        .limit(limit)
        .forUpdate()
        .skipLocked(),
    )
    .returning(['j.id', 'j.tenant_id', 'j.outbox_id', 'j.practice', 't.schema_name as schema'])
    .execute();
  return rows;
}

async function finish(
  tx: Kysely<Database>,
  job: Job,
  status: SmsStatus,
  extra: { code?: string; detail?: string; id?: string | null; cost?: number | null; provider?: string } = {},
) {
  const over = status !== 'SUBMITTED';
  await tx
    .updateTable('notification_outbox')
    .set({
      status,
      error_category: extra.code ?? null,
      error_message: extra.detail ?? null,
      provider_message_id: extra.id ?? null,
      provider_name: extra.provider ?? null,
      estimated_cost: extra.cost ?? null,
      claimed_by: null,
      claimed_until: null,
      updated_at: new Date(),
      ...(status === 'SUBMITTED' || status === 'UNCERTAIN' ? { submitted_at: new Date() } : {}),
      ...(over ? { finalized_at: new Date() } : {}),
      // Kept only while it could still be needed: a failed message can be sent again, a practice one can be read.
      ...((status === 'SUBMITTED' && extra.provider !== 'practice') || status === 'CANCELLED' ? { payload_ciphertext: null } : {}),
    })
    .where('id', '=', job.outbox_id)
    .execute();
  await tx
    .insertInto('notification_delivery_events')
    .values({ id: randomUUID(), notification_id: job.outbox_id, provider_reference: extra.id ?? null, reported_status: status })
    .execute();
  await tx
    .withSchema('platform')
    .updateTable('sms_jobs')
    .set({ status, claimed_by: null, claimed_until: null, updated_at: new Date() })
    .where('id', '=', job.id)
    .execute();
}

/** Why a message should no longer go out, if so. */
async function stale(tx: Kysely<Database>, event: string, appointmentId: string | null): Promise<boolean> {
  if (!appointmentId || event === 'CANCELLATION') return false;
  const a = await tx
    .selectFrom('appointments as a')
    .innerJoin('queue_entries as q', 'q.appointment_id', 'a.id')
    .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .select(['a.status', 'q.state', 's.status as session', 's.end_at'])
    .where('a.id', '=', appointmentId)
    .executeTakeFirst();
  if (a?.status !== 'CONFIRMED' || a.end_at < new Date()) return true;
  if (event === 'APPROACHING_TURN') return a.state !== 'WAITING';
  if (event === 'SESSION_DELAY') return a.session !== 'DELAYED';
  return false;
}

async function process1(job: Job, send: (p: Payload, sender: string) => Promise<Outcome>, gateway: Awaited<ReturnType<typeof readGateway>>) {
  const clinic = clinicDb(job.schema);
  const ready = await clinic.transaction().execute(async (tx) => {
    const m = await tx.selectFrom('notification_outbox').selectAll().where('id', '=', job.outbox_id).forUpdate().executeTakeFirst();
    if (m?.status !== 'PENDING') {
      await tx
        .withSchema('platform')
        .updateTable('sms_jobs')
        .set({ status: m?.status ?? 'CANCELLED', claimed_by: null, claimed_until: null })
        .where('id', '=', job.id)
        .execute();
      return null;
    }
    if (m.claimed_by && m.claimed_until && m.claimed_until > new Date()) return null; // another sender has it right now
    if (m.claimed_by) {
      // An earlier sender stopped halfway. It may have gone out, so a person decides.
      await finish(tx, job, 'UNCERTAIN', { code: 'INTERRUPTED', detail: 'Sending was interrupted' });
      return null;
    }
    if (await stale(tx, m.event_type, m.appointment_id)) {
      await finish(tx, job, 'CANCELLED', { code: 'NOT_NEEDED' });
      return null;
    }
    const practice = gateway.mode === 'PRACTICE';
    if (!gateway.ready || job.practice !== practice) {
      await finish(tx, job, 'SKIPPED', { code: gateway.mode === 'OFF' ? 'PLATFORM_OFF' : 'MODE_CHANGED' });
      return null;
    }
    let payload: Payload;
    try {
      payload = JSON.parse(open(m.payload_ciphertext ?? ''));
    } catch {
      await finish(tx, job, 'FAILED', { code: 'UNREADABLE', detail: 'The message could not be read' });
      return null;
    }
    await tx
      .updateTable('notification_outbox')
      .set({ attempts: m.attempts + 1, claimed_by: me, claimed_until: sql`now() + make_interval(secs => ${LEASE})`, updated_at: new Date() })
      .where('id', '=', m.id)
      .execute();
    return { payload, attempts: m.attempts + 1, max: m.max_attempts };
  });
  if (!ready) return;

  // Outside any transaction: a slow SMS company must not hold database locks.
  const out = await send(ready.payload, gateway.sender_id);
  const provider = gateway.mode === 'PRACTICE' ? 'practice' : gateway.provider.toLowerCase();
  await clinic.transaction().execute(async (tx) => {
    if (out.result === 'ACCEPTED') return finish(tx, job, 'SUBMITTED', { id: out.id, cost: out.cost ?? Number(gateway.unit_cost), provider });
    if (out.result === 'UNCERTAIN') return finish(tx, job, 'UNCERTAIN', { code: out.code, detail: out.detail, id: out.id, provider });
    if (out.result === 'TEMPORARY' && ready.attempts < ready.max) {
      const next = sql<Date>`now() + make_interval(secs => ${backoff(ready.attempts)})`;
      await tx
        .updateTable('notification_outbox')
        .set({
          claimed_by: null,
          claimed_until: null,
          error_category: out.code,
          error_message: out.detail,
          provider_name: provider,
          next_attempt_at: next,
          updated_at: new Date(),
        })
        .where('id', '=', job.outbox_id)
        .execute();
      await tx
        .withSchema('platform')
        .updateTable('sms_jobs')
        .set({ next_attempt_at: next, claimed_by: null, claimed_until: null, updated_at: new Date() })
        .where('id', '=', job.id)
        .execute();
      return;
    }
    return finish(tx, job, 'FAILED', { code: out.code, detail: out.detail, provider });
  });
}

/** Sends what is due. Returns how many were handled, so the loop knows whether to look again at once. */
export async function sendDue(limit = 5, override?: (p: Payload) => Promise<Outcome>): Promise<number> {
  const jobs = await claim(limit);
  if (!jobs.length) return 0;
  const gateway = await readGateway();
  const send =
    override ??
    ((p: Payload, sender: string) =>
      gateway.mode === 'PRACTICE'
        ? practiceSend({ to: p.to, sender, message: p.message })
        : liveSend(accountOf(gateway), { to: p.to, sender, message: p.message }));
  // Together, so every send in the batch finishes well inside its claim.
  await Promise.all(
    jobs.map((job) => process1(job, send, gateway).catch((error) => console.error('SMS job failed', job.id, error instanceof Error ? error.message : error))),
  );
  return jobs.length;
}
