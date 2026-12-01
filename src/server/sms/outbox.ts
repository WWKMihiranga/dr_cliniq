import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import { maskPhone } from '@/lib/phone';
import type { smsSettings } from '@/lib/sms-validation';
import { showDay, showTime } from '@/lib/time';
import { audit } from '../audit';
import { seal, sha256 } from '../auth/crypto';
import type { ClinicUser } from '../auth/session';
import type { ClinicContext } from '../context';
import { clinicDb, type Database } from '../db';
import type { SmsEvent } from '../db/clinic-types';
import type { SmsStatus } from '../db/types';
import { UserError } from '../errors';
import { issueLink } from '../queue/links';
import { readGateway } from './gateway';
import { fill, SESSION_CANCELLED, shortReason } from './text';

export type Payload = { to: string; message: string };
type Message = { appointmentId: string; event: SmsEvent; key: string; ahead?: number; hint?: string; sessionReason?: string };

const FLAG = {
  BOOKING_CONFIRMATION: 'booking_confirmation_enabled',
  CANCELLATION: 'cancellation_enabled',
  RESCHEDULE: 'reschedule_enabled',
  APPROACHING_TURN: 'approaching_turn_enabled',
  SESSION_DELAY: 'delay_alert_enabled',
} as const;

const settingsOf = (tx: Kysely<Database>) => tx.selectFrom('notification_settings').selectAll().executeTakeFirstOrThrow();

/**
 * Writes the message in the same transaction as the change it announces, so neither can exist without the other.
 * Sending happens later, in the worker.
 */
export async function announce(tx: Kysely<Database>, ctx: ClinicContext, m: Message): Promise<void> {
  const settings = await settingsOf(tx);
  if (!settings.enabled || !settings[FLAG[m.event]]) return;
  const a = await tx
    .selectFrom('appointments as a')
    .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .select(['a.id', 'a.patient_id', 'a.session_id', 'a.queue_number', 's.local_date', 's.start_at', 's.end_at'])
    .where('a.id', '=', m.appointmentId)
    .executeTakeFirst();
  if (!a) return;
  const contact = await tx
    .selectFrom('patient_contacts')
    .select(['id', 'normalized_value'])
    .where('patient_id', '=', a.patient_id)
    .where('contact_type', 'in', ['MOBILE', 'GUARDIAN_MOBILE'])
    .where('normalized_value', 'like', '+947%')
    .orderBy('is_primary', 'desc')
    .orderBy('created_at')
    .executeTakeFirst();
  const gateway = await readGateway(tx);
  const tenant = await tx.withSchema('platform').selectFrom('tenants').select('sms_enabled').where('id', '=', ctx.tenantId).executeTakeFirst();
  const why = !contact ? 'NO_MOBILE' : gateway.mode === 'OFF' ? 'PLATFORM_OFF' : !gateway.ready ? 'NOT_SET_UP' : !tenant?.sms_enabled ? 'CLINIC_OFF' : null;
  const row = {
    id: randomUUID(),
    appointment_id: a.id,
    session_id: a.session_id,
    patient_id: a.patient_id,
    contact_id: contact?.id ?? null,
    event_type: m.event,
    recipient_masked: contact ? maskPhone(contact.normalized_value) : 'No mobile',
    recipient_e164_hash: contact ? sha256(`${ctx.tenantId}:${contact.normalized_value}`) : sha256(m.key),
    dedupe_key: m.key,
  };
  if (why || !contact) {
    await tx
      .insertInto('notification_outbox')
      .values({ ...row, status: 'SKIPPED', error_category: why, finalized_at: new Date() })
      .onConflict((oc) => oc.column('dedupe_key').doNothing())
      .execute();
    return;
  }
  const template = await tx
    .selectFrom('notification_templates')
    .select(['template_body', 'version'])
    .where('event_type', '=', m.event)
    .where('language', '=', settings.language)
    .where('enabled', '=', true)
    .where('approval_status', '=', 'APPROVED')
    .orderBy('version', 'desc')
    .executeTakeFirst();
  if (!template) return;
  if (await tx.selectFrom('notification_outbox').select('id').where('dedupe_key', '=', m.key).executeTakeFirst()) return;
  const link = m.event === 'CANCELLATION' ? undefined : await issueLink(tx, ctx, a.id, a.end_at);
  const phone = m.sessionReason ? (await tx.selectFrom('billing_settings').select('contact').executeTakeFirst())?.contact.trim() : '';
  const message = fill(m.sessionReason ? SESSION_CANCELLED : template.template_body, {
    clinicName: ctx.clinicName,
    queueDisplay: String(a.queue_number).padStart(3, '0'),
    sessionDate: `${showDay(a.local_date)} ${showTime(a.start_at)}`,
    trackingUrl: link,
    peopleAhead: m.ahead === undefined ? '' : String(m.ahead),
    delayHint: m.hint ? `: ${shortReason(m.hint)}` : '',
    reason: m.sessionReason ? shortReason(m.sessionReason) : '',
    contact: phone ? `the clinic on ${phone}` : 'the clinic',
  });
  const payload: Payload = { to: contact.normalized_value, message };
  const added = await tx
    .insertInto('notification_outbox')
    .values({ ...row, template_version: template.version, payload_ciphertext: seal(JSON.stringify(payload)) })
    .onConflict((oc) => oc.column('dedupe_key').doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!added) return;
  await tx
    .withSchema('platform')
    .insertInto('sms_jobs')
    .values({ tenant_id: ctx.tenantId, outbox_id: row.id, practice: gateway.mode === 'PRACTICE' })
    .execute();
  await sql`SELECT pg_notify('sms_due', '')`.execute(tx);
}

/** Drops messages that are still waiting for a booking that changed. */
export async function withdraw(tx: Kysely<Database>, appointmentId: string) {
  const gone = await tx
    .updateTable('notification_outbox')
    .set({ status: 'CANCELLED', error_category: 'BOOKING_CHANGED', payload_ciphertext: null, finalized_at: new Date(), updated_at: new Date() })
    .where('appointment_id', '=', appointmentId)
    .where('status', '=', 'PENDING')
    .where('claimed_by', 'is', null)
    .returning('id')
    .execute();
  if (gone.length)
    await tx
      .withSchema('platform')
      .updateTable('sms_jobs')
      .set({ status: 'CANCELLED', updated_at: new Date() })
      .where(
        'outbox_id',
        'in',
        gone.map((g) => g.id),
      )
      .execute();
}

/** Tells the next few waiting patients. Runs after the queue moved and must never undo that move. */
export async function announceTurns(ctx: ClinicContext, sessionId: string) {
  await clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const settings = await settingsOf(tx);
      if (!settings.enabled || !settings.approaching_turn_enabled) return;
      const waiting = await tx
        .selectFrom('queue_entries as q')
        .innerJoin('appointments as a', 'a.id', 'q.appointment_id')
        .select('a.id')
        .where('q.session_id', '=', sessionId)
        .where('q.state', '=', 'WAITING')
        .where('a.status', '=', 'CONFIRMED')
        .orderBy('q.queue_number')
        .limit(settings.approaching_threshold + 1)
        .execute();
      for (const [ahead, w] of waiting.entries()) await announce(tx, ctx, { appointmentId: w.id, event: 'APPROACHING_TURN', key: `TURN:${w.id}`, ahead });
    });
}

export async function readSettings(user: ClinicUser) {
  return settingsOf(clinicDb(user.schema));
}

export async function saveSettings(user: ClinicUser, input: z.infer<typeof smsSettings>) {
  await clinicDb(user.schema)
    .updateTable('notification_settings')
    .set({
      enabled: input.enabled,
      booking_confirmation_enabled: input.booking,
      cancellation_enabled: input.cancellation,
      reschedule_enabled: input.move,
      approaching_turn_enabled: input.turn,
      delay_alert_enabled: input.delay,
      approaching_threshold: input.threshold,
      updated_at: new Date(),
      updated_by: user.userId,
    })
    .execute();
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'sms_settings.updated' });
}

export const SMS_PAGE = 25;
export type SmsFilter = { from?: string; to?: string; status?: SmsStatus; event?: SmsEvent; patientId?: string; appointmentId?: string; page?: number };

export async function listMessages(schema: string, f: SmsFilter) {
  let q = clinicDb(schema).selectFrom('notification_outbox');
  if (f.status) q = q.where('status', '=', f.status);
  if (f.event) q = q.where('event_type', '=', f.event);
  if (f.patientId) q = q.where('patient_id', '=', f.patientId);
  if (f.appointmentId) q = q.where('appointment_id', '=', f.appointmentId);
  if (f.from) q = q.where(sql<boolean>`(created_at AT TIME ZONE 'Asia/Colombo')::date >= ${f.from}::date`);
  if (f.to) q = q.where(sql<boolean>`(created_at AT TIME ZONE 'Asia/Colombo')::date <= ${f.to}::date`);
  const totals = await q
    .select([
      sql<number>`count(*)::int`.as('total'),
      sql<number>`count(*) FILTER (WHERE status IN ('SUBMITTED','DELIVERED') AND provider_name IS DISTINCT FROM 'practice')::int`.as('sent'),
      sql<number>`count(*) FILTER (WHERE provider_name = 'practice')::int`.as('practice'),
      sql<number>`count(*) FILTER (WHERE status IN ('FAILED','UNCERTAIN'))::int`.as('problems'),
      sql<number>`count(*) FILTER (WHERE status IN ('SKIPPED','CANCELLED'))::int`.as('notSent'),
      sql<string>`coalesce(sum(estimated_cost) FILTER (WHERE status IN ('SUBMITTED','DELIVERED')), 0)::numeric(12,2)::text`.as('cost'),
    ])
    .executeTakeFirstOrThrow();
  const page = Math.max(1, f.page ?? 1);
  const items = await q
    .select(['id', 'event_type', 'recipient_masked', 'status', 'provider_name', 'error_category', 'created_at'])
    .orderBy('created_at', 'desc')
    .orderBy('id')
    .limit(SMS_PAGE)
    .offset((page - 1) * SMS_PAGE)
    .execute();
  return { items, totals, page };
}

export async function getMessage(user: ClinicUser, id: string) {
  const m = await clinicDb(user.schema)
    .selectFrom('notification_outbox as o')
    .leftJoin('patients as p', 'p.id', 'o.patient_id')
    .selectAll('o')
    .select(['p.full_name'])
    .where('o.id', '=', id)
    .executeTakeFirst();
  if (!m) return null;
  const history = await clinicDb(user.schema)
    .selectFrom('notification_delivery_events')
    .select(['id', 'reported_status', 'recorded_at'])
    .where('notification_id', '=', id)
    .orderBy('recorded_at')
    .execute();
  return { ...m, history };
}

export async function retryMessage(user: ClinicUser, id: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const m = await tx
        .selectFrom('notification_outbox')
        .select(['status', 'attempts', 'max_attempts', 'payload_ciphertext'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!m || !['FAILED', 'UNCERTAIN'].includes(m.status)) throw new UserError('This message does not need to be sent again.');
      if (m.attempts >= m.max_attempts || !m.payload_ciphertext) throw new UserError('This message was tried too many times. Please phone the patient.');
      await tx
        .updateTable('notification_outbox')
        .set({
          status: 'PENDING',
          claimed_by: null,
          claimed_until: null,
          error_category: null,
          error_message: null,
          finalized_at: null,
          updated_at: new Date(),
        })
        .where('id', '=', id)
        .execute();
      await tx
        .withSchema('platform')
        .updateTable('sms_jobs')
        .set({ status: 'PENDING', next_attempt_at: new Date(), claimed_by: null, claimed_until: null, updated_at: new Date() })
        .where('tenant_id', '=', user.tenantId)
        .where('outbox_id', '=', id)
        .execute();
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'sms.retried', targetType: 'sms', targetId: id }, tx);
      await sql`SELECT pg_notify('sms_due', '')`.execute(tx);
    });
}
