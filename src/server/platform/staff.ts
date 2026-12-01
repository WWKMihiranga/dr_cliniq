import 'server-only';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { legal } from '@/config/legal';
import type { acceptInvite, staffInvite } from '@/lib/validation';
import { audit } from '../audit';
import { newToken, sha256 } from '../auth/crypto';
import { hashPassword } from '../auth/password';
import type { ClinicUser } from '../auth/session';
import { db } from '../db';
import { assertClinicSchema } from '../db/identifiers';
import { UserError } from '../errors';

export async function listStaff(tenantId: string) {
  return db()
    .selectFrom('memberships as m')
    .innerJoin('users as u', 'u.id', 'm.user_id')
    .select(['m.id', 'm.user_id', 'u.name', 'u.email', 'm.role', 'm.active'])
    .select((eb) =>
      eb.exists(eb.selectFrom('user_mfa as f').select('f.user_id').whereRef('f.user_id', '=', 'u.id').where('f.confirmed_at', 'is not', null)).as('two_step'),
    )
    .where('m.tenant_id', '=', tenantId)
    .orderBy('m.active', 'desc')
    .orderBy('u.name')
    .execute();
}

export async function listInvites(tenantId: string) {
  return db()
    .selectFrom('staff_invitations')
    .select(['id', 'email', 'role', 'expires_at'])
    .where('tenant_id', '=', tenantId)
    .where('accepted_at', 'is', null)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', new Date())
    .orderBy('created_at', 'desc')
    .execute();
}

export async function invite(user: ClinicUser, input: z.infer<typeof staffInvite>): Promise<string> {
  const taken = await db().selectFrom('users').select('id').where('email', '=', input.email).executeTakeFirst();
  if (taken) throw new UserError('This email already has an account. Use a different one.');
  const token = newToken();
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx
        .updateTable('staff_invitations')
        .set({ revoked_at: new Date() })
        .where('tenant_id', '=', user.tenantId)
        .where('email', '=', input.email)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .execute();
      await tx
        .insertInto('staff_invitations')
        .values({
          token_hash: sha256(token),
          tenant_id: user.tenantId,
          role: input.role,
          doctor_id: null,
          email: input.email,
          expires_at: new Date(Date.now() + 48 * 3_600_000),
          created_by: user.userId,
        })
        .execute();
    });
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'staff.invited', metadata: { role: input.role } });
  return `${process.env.APP_URL}/invite/${token}`;
}

export async function cancelInvite(user: ClinicUser, id: string) {
  await db()
    .updateTable('staff_invitations')
    .set({ revoked_at: new Date() })
    .where('id', '=', id)
    .where('tenant_id', '=', user.tenantId)
    .where('accepted_at', 'is', null)
    .execute();
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'staff.invite_cancelled', targetId: id });
}

export async function findInvite(token: string) {
  return db()
    .selectFrom('staff_invitations as i')
    .innerJoin('tenants as t', 't.id', 'i.tenant_id')
    .select(['i.id', 'i.email', 'i.role', 'i.tenant_id', 'i.doctor_id', 't.clinic_name', 't.schema_name'])
    .where('i.token_hash', '=', sha256(token))
    .where('i.accepted_at', 'is', null)
    .where('i.revoked_at', 'is', null)
    .where('i.expires_at', '>', new Date())
    .where('t.status', '=', 'ACTIVE')
    .executeTakeFirst();
}

export async function accept(input: z.infer<typeof acceptInvite>) {
  const found = await findInvite(input.token);
  if (!found) throw new UserError('This invitation has expired or was already used. Ask your manager for a new one.');
  const password_hash = await hashPassword(input.password);
  await db()
    .transaction()
    .execute(async (tx) => {
      const claimed = await tx
        .updateTable('staff_invitations')
        .set({ accepted_at: new Date() })
        .where('id', '=', found.id)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (claimed.numUpdatedRows === 0n) throw new UserError('This invitation was already used.');
      const user = await tx
        .insertInto('users')
        .values({ name: input.name, email: found.email, password_hash, terms_version: legal.version, terms_accepted_at: new Date() })
        .onConflict((oc) => oc.column('email').doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!user) throw new UserError('This email already has an account. Ask your manager to invite a different one.');
      await tx.insertInto('memberships').values({ tenant_id: found.tenant_id, user_id: user.id, role: found.role }).execute();
      if (found.doctor_id) {
        const clinic = tx.withSchema(assertClinicSchema(found.schema_name));
        const doctor = await clinic.selectFrom('doctors').select('status').where('id', '=', found.doctor_id).executeTakeFirst();
        if (doctor?.status !== 'ACTIVE') throw new UserError('This doctor profile is not active. Ask your manager.');
        await clinic
          .insertInto('doctor_user_links')
          .values({ id: randomUUID(), doctor_id: found.doctor_id, user_id: user.id })
          .onConflict((oc) => oc.column('doctor_id').doUpdateSet({ user_id: user.id, active: true }))
          .execute();
      }
    });
  await audit({ tenantId: found.tenant_id, action: 'staff.joined', metadata: { role: found.role } });
}

/** Managers cannot remove themselves, so a clinic never loses its last manager this way. */
export async function setStaffActive(user: ClinicUser, membershipId: string, active: boolean) {
  const row = await db()
    .updateTable('memberships')
    .set({ active })
    .where('id', '=', membershipId)
    .where('tenant_id', '=', user.tenantId)
    .where('user_id', '<>', user.userId)
    .where('role', '<>', 'MANAGER')
    .returning('user_id')
    .executeTakeFirst();
  if (!row) throw new UserError('This person cannot be changed here.');
  if (!active) {
    await db()
      .updateTable('sessions')
      .set({ revoked_at: new Date() })
      .where('user_id', '=', row.user_id)
      .where('tenant_id', '=', user.tenantId)
      .where('revoked_at', 'is', null)
      .execute();
  }
  await audit({
    actorId: user.userId,
    tenantId: user.tenantId,
    action: active ? 'staff.restored' : 'staff.removed',
    targetType: 'user',
    targetId: row.user_id,
  });
}
