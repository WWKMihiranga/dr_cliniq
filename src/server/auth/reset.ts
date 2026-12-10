import 'server-only';
import { audit } from '../audit';
import { db } from '../db';
import { UserError } from '../errors';
import { sendMail } from '../mail';
import { newToken, sha256 } from './crypto';
import { disableMfa } from './mfa';
import { hashPassword } from './password';
import type { AdminUser, ClinicUser } from './session';

const HOURS = 2;

/** A new link ends the earlier ones. */
async function makeLink(userId: string, by: string | null): Promise<string> {
  const token = newToken();
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx.updateTable('password_resets').set({ used_at: new Date() }).where('user_id', '=', userId).where('used_at', 'is', null).execute();
      await tx
        .insertInto('password_resets')
        .values({ token_hash: sha256(token), user_id: userId, created_by: by, expires_at: new Date(Date.now() + HOURS * 3_600_000) })
        .execute();
    });
  return `${process.env.APP_URL}/reset/${token}`;
}

/** Says nothing about whether the email is known. */
export async function emailLink(email: string) {
  const u = await db().selectFrom('users').select(['id', 'name']).where('email', '=', email).where('active', '=', true).executeTakeFirst();
  if (!u) return;
  const link = await makeLink(u.id, null);
  await sendMail(
    email,
    'Choose a new password',
    `Hello ${u.name},\n\nOpen this link to choose a new password. It works once, for ${HOURS} hours.\n\n${link}\n\nIf you did not ask for this, do nothing. Your password stays the same.`,
  );
}

export async function findReset(token: string) {
  return db()
    .selectFrom('password_resets as r')
    .innerJoin('users as u', 'u.id', 'r.user_id')
    .select(['u.id', 'u.email', 'u.name'])
    .where('r.token_hash', '=', sha256(token))
    .where('r.used_at', 'is', null)
    .where('r.expires_at', '>', new Date())
    .where('u.active', '=', true)
    .executeTakeFirst();
}

/** Signs the person out everywhere. Two-step sign in stays as it was. */
export async function choosePassword(token: string, password: string): Promise<'admin' | 'clinic'> {
  const password_hash = await hashPassword(password);
  return db()
    .transaction()
    .execute(async (tx) => {
      const used = await tx
        .updateTable('password_resets')
        .set({ used_at: new Date() })
        .where('token_hash', '=', sha256(token))
        .where('used_at', 'is', null)
        .where('expires_at', '>', new Date())
        .returning('user_id')
        .executeTakeFirst();
      if (!used) throw new UserError('This link has ended or was already used. Ask for a new one.');
      const u = await tx
        .updateTable('users')
        .set({ password_hash, updated_at: new Date() })
        .where('id', '=', used.user_id)
        .where('active', '=', true)
        .returning('id')
        .executeTakeFirst();
      if (!u) throw new UserError('This account is not active.');
      await tx.updateTable('sessions').set({ revoked_at: new Date() }).where('user_id', '=', u.id).where('revoked_at', 'is', null).execute();
      await audit({ actorId: u.id, action: 'password.changed', targetType: 'user', targetId: u.id }, tx as never);
      const admin = await tx.selectFrom('admins').select('user_id').where('user_id', '=', u.id).executeTakeFirst();
      return admin ? 'admin' : 'clinic';
    });
}

/**
 * A manager helps their own desk staff. Managers and doctors are helped by the platform: a manager who could choose a
 * doctor's password could sign medical notes in the doctor's name.
 */
async function staffMember(user: ClinicUser, membershipId: string) {
  const m = await db()
    .selectFrom('memberships as m')
    .innerJoin('users as u', 'u.id', 'm.user_id')
    .select(['m.user_id', 'u.name'])
    .where('m.id', '=', membershipId)
    .where('m.tenant_id', '=', user.tenantId)
    .where('m.active', '=', true)
    .where('m.role', 'in', ['CASHIER', 'RECEPTIONIST'])
    .executeTakeFirst();
  if (!m) throw new UserError('This person cannot be changed here.');
  return m;
}

export async function staffLink(user: ClinicUser, membershipId: string): Promise<string> {
  const m = await staffMember(user, membershipId);
  const link = await makeLink(m.user_id, user.userId);
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'password.link_made', targetType: 'user', targetId: m.user_id });
  return link;
}

async function endTwoStep(userId: string) {
  await disableMfa(userId);
  await db().updateTable('sessions').set({ revoked_at: new Date() }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
}

export async function staffTwoStepOff(user: ClinicUser, membershipId: string) {
  const m = await staffMember(user, membershipId);
  await endTwoStep(m.user_id);
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'two_step.reset', targetType: 'user', targetId: m.user_id });
}

async function manager(tenantId: string) {
  const m = await db()
    .selectFrom('memberships')
    .select('user_id')
    .where('tenant_id', '=', tenantId)
    .where('role', '=', 'MANAGER')
    .where('active', '=', true)
    .orderBy('created_at')
    .executeTakeFirst();
  if (!m) throw new UserError('This clinic has no active manager.');
  return m.user_id;
}

export async function managerLink(admin: AdminUser, tenantId: string): Promise<string> {
  const id = await manager(tenantId);
  const link = await makeLink(id, admin.userId);
  await audit({ actorId: admin.userId, tenantId, action: 'password.link_made', targetType: 'user', targetId: id });
  return link;
}

export async function managerTwoStepOff(admin: AdminUser, tenantId: string) {
  const id = await manager(tenantId);
  await endTwoStep(id);
  await audit({ actorId: admin.userId, tenantId, action: 'two_step.reset', targetType: 'user', targetId: id });
}

/** A clinic's doctors who can sign in, for the platform admin to help. */
export async function clinicDoctors(tenantId: string) {
  return db()
    .selectFrom('memberships as m')
    .innerJoin('users as u', 'u.id', 'm.user_id')
    .select(['m.id', 'u.name', 'u.email'])
    .select((eb) =>
      eb.exists(eb.selectFrom('user_mfa as f').select('f.user_id').whereRef('f.user_id', '=', 'u.id').where('f.confirmed_at', 'is not', null)).as('two_step'),
    )
    .where('m.tenant_id', '=', tenantId)
    .where('m.role', '=', 'DOCTOR')
    .where('m.active', '=', true)
    .orderBy('u.name')
    .execute();
}

async function doctorMember(membershipId: string) {
  const m = await db()
    .selectFrom('memberships')
    .select(['user_id', 'tenant_id'])
    .where('id', '=', membershipId)
    .where('role', '=', 'DOCTOR')
    .where('active', '=', true)
    .executeTakeFirst();
  if (!m) throw new UserError('This doctor cannot be changed here.');
  return m;
}

export async function doctorLink(admin: AdminUser, membershipId: string): Promise<string> {
  const m = await doctorMember(membershipId);
  const link = await makeLink(m.user_id, admin.userId);
  await audit({ actorId: admin.userId, tenantId: m.tenant_id, action: 'password.link_made', targetType: 'user', targetId: m.user_id });
  return link;
}

export async function doctorTwoStepOff(admin: AdminUser, membershipId: string) {
  const m = await doctorMember(membershipId);
  await endTwoStep(m.user_id);
  await audit({ actorId: admin.userId, tenantId: m.tenant_id, action: 'two_step.reset', targetType: 'user', targetId: m.user_id });
}
