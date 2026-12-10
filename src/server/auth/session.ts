import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { ClinicRole } from '@/lib/roles';
import { db } from '../db';
import { assertClinicSchema } from '../db/identifiers';
import type { MfaState } from '../db/types';
import { newToken, sha256 } from './crypto';

export type Context = 'admin' | 'clinic';
const HOURS = 12;
/** Signed out after this long with no page opened and nothing done. An open live queue counts as activity. */
export const IDLE_MINUTES: Record<Context, number> = { admin: 15, clinic: 30 };
/** Activity is written at most this often. */
const TOUCH_MS = 60_000;
const secure = () => (process.env.APP_URL ?? '').startsWith('https://');
const cookieName = (context: Context) => `${secure() ? '__Host-' : ''}kq_${context}`;

export async function startSession(input: { userId: string; context: Context; tenantId?: string; mfaState: MfaState }) {
  const token = newToken();
  const expires = new Date(Date.now() + HOURS * 3_600_000);
  await db()
    .insertInto('sessions')
    .values({
      user_id: input.userId,
      token_hash: sha256(token),
      context: input.context,
      tenant_id: input.tenantId ?? null,
      mfa_state: input.mfaState,
      expires_at: expires,
    })
    .execute();
  (await cookies()).set(cookieName(input.context), token, { httpOnly: true, sameSite: 'lax', secure: secure(), path: '/', expires });
}

export async function endSession(context: Context) {
  const jar = await cookies();
  const token = jar.get(cookieName(context))?.value;
  if (token) {
    await db().updateTable('sessions').set({ revoked_at: new Date() }).where('token_hash', '=', sha256(token)).execute();
  }
  jar.delete({ name: cookieName(context), path: '/', secure: secure() });
}

/** Per request: whether this request found its sign-in ended for being idle. */
const idle = cache((_context: Context) => ({ ended: false }));

export async function touchSession(sessionId: string) {
  await db().updateTable('sessions').set({ last_seen_at: new Date() }).where('id', '=', sessionId).where('revoked_at', 'is', null).execute();
}

const readSession = cache(async (context: Context) => {
  const token = (await cookies()).get(cookieName(context))?.value;
  if (!token) return null;
  const found = await db()
    .selectFrom('sessions as s')
    .innerJoin('users as u', 'u.id', 's.user_id')
    .select(['s.id', 's.user_id', 's.tenant_id', 's.mfa_state', 's.last_seen_at', 'u.name', 'u.email'])
    .where('s.token_hash', '=', sha256(token))
    .where('s.context', '=', context)
    .where('s.revoked_at', 'is', null)
    .where('s.expires_at', '>', new Date())
    .where('u.active', '=', true)
    .executeTakeFirst();
  if (!found) return null;
  const { last_seen_at, ...row } = found;
  const quiet = Date.now() - last_seen_at.getTime();
  if (quiet > IDLE_MINUTES[context] * 60_000) {
    await db().updateTable('sessions').set({ revoked_at: new Date() }).where('id', '=', row.id).execute();
    idle(context).ended = true;
    return null;
  }
  if (quiet > TOUCH_MS) await touchSession(row.id);
  return row;
});

/** The sign-in page to send someone to, saying why when they were idle. */
const signInPage = (context: Context) => {
  const page = context === 'admin' ? '/admin/sign-in' : '/sign-in';
  return idle(context).ended ? `${page}?idle=1` : page;
};

export type AdminUser = { sessionId: string; userId: string; name: string; email: string; mfaState: MfaState };

/** Live admin session in any two-factor state. */
export const pendingAdmin = cache(async (): Promise<AdminUser | null> => {
  const s = await readSession('admin');
  if (!s) return null;
  const admin = await db().selectFrom('admins').select('user_id').where('user_id', '=', s.user_id).where('active', '=', true).executeTakeFirst();
  return admin ? { sessionId: s.id, userId: s.user_id, name: s.name, email: s.email, mfaState: s.mfa_state } : null;
});

export async function requireAdmin(): Promise<AdminUser> {
  const admin = await pendingAdmin();
  if (!admin) redirect(signInPage('admin'));
  if (admin.mfaState !== 'DONE') redirect('/admin/verify');
  return admin;
}

export type ClinicUser = {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  mfaState: MfaState;
  role: ClinicRole;
  tenantId: string;
  clinicName: string;
  schema: string;
};

/** Live clinic session in any two-factor state. Role and clinic status are read on every request. */
export const pendingClinicUser = cache(async (): Promise<ClinicUser | null> => {
  const s = await readSession('clinic');
  if (!s?.tenant_id) return null;
  const m = await db()
    .selectFrom('memberships as m')
    .innerJoin('tenants as t', 't.id', 'm.tenant_id')
    .select(['m.role', 't.clinic_name', 't.schema_name'])
    .where('m.user_id', '=', s.user_id)
    .where('m.tenant_id', '=', s.tenant_id)
    .where('m.active', '=', true)
    .where('t.status', '=', 'ACTIVE')
    .executeTakeFirst();
  if (!m) return null;
  return {
    sessionId: s.id,
    userId: s.user_id,
    name: s.name,
    email: s.email,
    mfaState: s.mfa_state,
    role: m.role,
    tenantId: s.tenant_id,
    clinicName: m.clinic_name,
    schema: assertClinicSchema(m.schema_name),
  };
});

/** Every clinic page and action starts here. Other roles are sent home, not shown the page. */
export async function requireClinic(...roles: ClinicRole[]): Promise<ClinicUser> {
  const user = await pendingClinicUser();
  if (!user) redirect(signInPage('clinic'));
  if (user.mfaState !== 'DONE') redirect('/verify');
  if (roles.length > 0 && !roles.includes(user.role)) redirect('/clinic');
  return user;
}
