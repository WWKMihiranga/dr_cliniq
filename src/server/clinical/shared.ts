import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { ClinicUser } from '../auth/session';
import { visible } from '../clinic/patients';
import type { Database } from '../db';
import { UserError } from '../errors';

/** Who looked at or changed a medical record. Cannot be edited later. */
export async function noteAccess(tx: Kysely<Database>, user: ClinicUser, action: string, type: string, id: string, metadata: Record<string, unknown> = {}) {
  await tx
    .insertInto('clinical_audit_events')
    .values({ id: randomUUID(), actor_id: user.userId, action, entity_type: type, entity_id: id, metadata: JSON.stringify({ role: user.role, ...metadata }) })
    .execute();
}

/** Doctors may touch only patients they treat. */
export async function assertTreats(tx: Kysely<Database>, user: ClinicUser, patientId: string) {
  const ok = await tx.selectFrom('patients as p').select('p.id').where('p.id', '=', patientId).where(visible(user)).executeTakeFirst();
  if (!ok) throw new UserError('This patient could not be found.');
}

export async function assertVerified(tx: Kysely<Database>, doctorId: string) {
  const d = await tx.selectFrom('doctors').select(['status', 'credential_review_status']).where('id', '=', doctorId).forShare().executeTakeFirst();
  if (d?.status !== 'ACTIVE' || d.credential_review_status !== 'VERIFIED') throw new UserError('Your manager must check your papers before you can sign.');
}
