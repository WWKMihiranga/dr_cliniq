import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import { newToken, sha256 } from '../auth/crypto';
import type { ClinicContext } from '../context';
import { clinicDb, type Database, db } from '../db';
import { UserError } from '../errors';

/** A new private link. Links sent earlier keep working until the booking ends. Only the hash is stored. */
export async function issueLink(tx: Kysely<Database>, ctx: ClinicContext, appointmentId: string, sessionEnd: Date): Promise<string> {
  if (!ctx.userId) throw new Error('A link is always made by a person');
  const token = newToken();
  const row = { id: randomUUID(), token_hash: sha256(token), expires_at: new Date(sessionEnd.getTime() + 48 * 3_600_000) };
  await tx
    .insertInto('appointment_tracking_tokens')
    .values({ ...row, appointment_id: appointmentId, created_by: ctx.userId })
    .execute();
  await tx
    .withSchema('platform')
    .insertInto('tracking_tokens')
    .values({ token_hash: row.token_hash, tenant_id: ctx.tenantId, tenant_token_id: row.id, expires_at: row.expires_at })
    .execute();
  return `${process.env.APP_URL}/track/${token}`;
}

export async function makeLink(ctx: ClinicContext, appointmentId: string): Promise<string> {
  return clinicDb(ctx.schema)
    .transaction()
    .execute(async (tx) => {
      const a = await tx
        .selectFrom('appointments as a')
        .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
        .select(['a.status', 's.end_at'])
        .where('a.id', '=', appointmentId)
        .executeTakeFirst();
      if (a?.status !== 'CONFIRMED') throw new UserError('This booking is not going ahead.');
      return issueLink(tx, ctx, appointmentId, a.end_at);
    });
}

/** Finds the clinic and booking behind a link. */
export async function followLink(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const hash = sha256(token);
  const route = await db()
    .selectFrom('tracking_tokens as k')
    .innerJoin('tenants as t', 't.id', 'k.tenant_id')
    .select(['k.tenant_token_id', 't.schema_name', 't.clinic_name'])
    .where('k.token_hash', '=', hash)
    .where('k.revoked_at', 'is', null)
    .where('k.expires_at', '>', new Date())
    .where('t.status', '=', 'ACTIVE')
    .executeTakeFirst();
  if (!route) return null;
  const row = await clinicDb(route.schema_name)
    .selectFrom('appointment_tracking_tokens as k')
    .innerJoin('appointments as a', 'a.id', 'k.appointment_id')
    .select(['a.id', 'a.session_id'])
    .where('k.id', '=', route.tenant_token_id)
    .where('k.token_hash', '=', hash)
    .where('k.revoked_at', 'is', null)
    .executeTakeFirst();
  return row ? { schema: route.schema_name, clinicName: route.clinic_name, appointmentId: row.id, sessionId: row.session_id } : null;
}
