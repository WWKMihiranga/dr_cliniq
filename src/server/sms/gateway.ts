import 'server-only';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { gateway } from '@/lib/sms-validation';
import { audit } from '../audit';
import { open, seal } from '../auth/crypto';
import { type Database, db } from '../db';
import { UserError } from '../errors';
import { type Account, checkAccount } from './providers';

export async function readGateway(within?: Kysely<Database>) {
  const row = await (within?.withSchema('platform') ?? db()).selectFrom('sms_gateway').selectAll().executeTakeFirstOrThrow();
  return { ...row, ready: row.mode === 'PRACTICE' || (row.mode === 'LIVE' && Boolean(row.api_key_sealed) && Boolean(row.sender_id)) };
}

export function accountOf(g: Awaited<ReturnType<typeof readGateway>>): Account {
  return {
    vendor: g.provider,
    baseUrl: g.base_url,
    userId: g.user_id,
    apiKey: g.api_key_sealed ? open(g.api_key_sealed) : '',
    timeoutMs: g.timeout_seconds * 1000,
  };
}

export async function saveGateway(adminId: string, input: z.infer<typeof gateway>) {
  const now = await readGateway();
  if (input.mode === 'LIVE') {
    if (!input.apiKey && !now.api_key_sealed) throw new UserError('Enter the API key', 'apiKey');
    if (!input.senderId) throw new UserError('Enter the sender name', 'senderId');
    if (input.provider === 'SMSLENZ' && !input.userId) throw new UserError('Enter the user ID', 'userId');
  }
  // A stored key must never be sent to a different address or company than it was entered for.
  const moved = input.baseUrl !== now.base_url || input.provider !== now.provider;
  if (moved && now.api_key_sealed && !input.apiKey) throw new UserError('Enter the API key again, because the company or web address changed', 'apiKey');
  await db()
    .updateTable('sms_gateway')
    .set({
      mode: input.mode,
      provider: input.provider,
      base_url: input.baseUrl,
      user_id: input.userId ?? '',
      sender_id: input.senderId ?? '',
      timeout_seconds: input.timeout,
      unit_cost: input.unitCost,
      ...(input.apiKey ? { api_key_sealed: seal(input.apiKey) } : {}),
      updated_at: new Date(),
      updated_by: adminId,
    })
    .execute();
  await audit({ actorId: adminId, action: 'sms_gateway.updated', metadata: { mode: input.mode, provider: input.provider, keyChanged: Boolean(input.apiKey) } });
}

export async function testGateway() {
  const g = await readGateway();
  if (!g.api_key_sealed) throw new UserError('Save an API key first.');
  return checkAccount(accountOf(g));
}

export async function setClinicSms(adminId: string, tenantId: string, on: boolean) {
  await db().updateTable('tenants').set({ sms_enabled: on, updated_at: new Date() }).where('id', '=', tenantId).execute();
  await audit({ actorId: adminId, tenantId, action: on ? 'clinic.sms_on' : 'clinic.sms_off' });
}

export async function senderSeen(): Promise<boolean> {
  const row = await db()
    .selectFrom('workers')
    .select('name')
    .where('name', '=', 'main')
    .where('seen_at', '>', sql<Date>`now() - interval '1 minute'`)
    .executeTakeFirst();
  return Boolean(row);
}

/** Sent, failed and estimated cost per clinic. Practice messages are counted apart and cost nothing. */
export async function usage(opts: { from: string; to: string; q?: string }) {
  const g = await readGateway();
  const unit = Number(g.unit_cost);
  const inRange = (eb: { ref: (c: 'j.created_at') => unknown }) =>
    sql<boolean>`(${eb.ref('j.created_at')} AT TIME ZONE 'Asia/Colombo')::date BETWEEN ${opts.from}::date AND ${opts.to}::date`;
  let q = db()
    .selectFrom('tenants as t')
    .leftJoin('sms_jobs as j', (j) => j.onRef('j.tenant_id', '=', 't.id').on((eb) => inRange(eb as never)))
    .select([
      't.id',
      't.clinic_name',
      't.sms_enabled',
      sql<number>`count(*) FILTER (WHERE j.status IN ('SUBMITTED','DELIVERED') AND NOT j.practice)::int`.as('sent'),
      sql<number>`count(*) FILTER (WHERE j.practice)::int`.as('practice'),
      sql<number>`count(*) FILTER (WHERE j.status IN ('FAILED','UNCERTAIN') AND NOT j.practice)::int`.as('failed'),
    ])
    .groupBy(['t.id', 't.clinic_name', 't.sms_enabled'])
    .orderBy('sent', 'desc')
    .orderBy('t.clinic_name')
    .limit(200);
  if (opts.q) q = q.where('t.clinic_name', 'ilike', `%${opts.q.replace(/[%_\\]/g, '\\$&')}%`);
  return (await q.execute()).map((r) => ({ ...r, cost: r.sent * unit }));
}
