'use server';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { legal } from '@/config/legal';
import { type ActionState, typed } from '@/lib/action-state';
import { acceptInvite, email as emailRule, fieldErrors, registration, resetPassword, signIn } from '@/lib/validation';
import { audit } from '@/server/audit';
import { confirmEnrolment, mfaEnabled, verifyMfa } from '@/server/auth/mfa';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import { allow, clearLimit, clientIp } from '@/server/auth/rate-limit';
import { choosePassword, emailLink } from '@/server/auth/reset';
import { type Context, endSession, pendingAdmin, pendingClinicUser, startSession } from '@/server/auth/session';
import { db } from '@/server/db';
import { mailReady } from '@/server/mail';
import { UserError } from '@/server/platform/clinics';
import { accept } from '@/server/platform/staff';

const WRONG = 'The email or password is not right. Please try again.';
const BUSY = 'Too many tries. Please wait 15 minutes and try again.';
const WAITING = 'Your clinic is still waiting for approval. We will let you know when you can sign in.';

/**
 * A clinic still waiting for approval has no account yet, so its owner is told so, but only when the email and the
 * password both match the request. One password check is made either way, so the reply takes the same time.
 */
async function checkPassword(form: FormData, clinic = false): Promise<{ state: ActionState } | { user: { id: string; email: string } }> {
  const parsed = signIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { state: { errors: fieldErrors(parsed.error), values: typed(form) } };
  const { email, password } = parsed.data;
  const ip = await clientIp();
  // Behind the proxy, wrong passwords count per email and address, so a stranger cannot lock someone out of their own
  // account; a higher count per email still slows guessing from many addresses. Without the proxy every request looks
  // the same, so the count is per email, as before.
  const here = ip === 'direct' ? email : `${email}|${ip}`;
  const perPerson = await allow('login', here, 10, 900);
  const perEmail = ip === 'direct' || (await allow('login-all', email, 50, 900));
  const perAddress = ip === 'direct' || (await allow('login-ip', ip, 60, 900));
  if (!perPerson || !perEmail || !perAddress) return { state: { message: BUSY, values: typed(form) } };
  const user = await db().selectFrom('users').select(['id', 'email', 'password_hash']).where('email', '=', email).where('active', '=', true).executeTakeFirst();
  const waiting =
    clinic && !user
      ? await db().selectFrom('registrations').select('password_hash').where('email', '=', email).where('status', '=', 'PENDING').executeTakeFirst()
      : undefined;
  const right = await verifyPassword(user ? user.password_hash : waiting?.password_hash, password);
  if (right && !user && waiting) return { state: { message: WAITING, values: typed(form) } };
  if (!right || !user) return { state: { message: WRONG, values: typed(form) } };
  await clearLimit('login', here);
  if (ip !== 'direct') await clearLimit('login-all', email);
  return { user };
}

export async function clinicSignIn(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await checkPassword(form, true);
  if ('state' in result) return result.state;
  const m = await db()
    .selectFrom('memberships as m')
    .innerJoin('tenants as t', 't.id', 'm.tenant_id')
    .select(['m.tenant_id', 'm.role', 't.status'])
    .where('m.user_id', '=', result.user.id)
    .where('m.active', '=', true)
    .executeTakeFirst();
  if (!m) return { message: WRONG, values: typed(form) };
  if (m.status !== 'ACTIVE') return { message: 'This clinic is not active at the moment. Please contact support.', values: typed(form) };
  const needsCode = await mfaEnabled(result.user.id);
  // Managers can see and download everything, so they must set up two-step sign in before going further.
  const mustEnrol = !needsCode && m.role === 'MANAGER';
  const mfaState = needsCode ? 'VERIFY' : mustEnrol ? 'ENROLL' : 'DONE';
  await startSession({ userId: result.user.id, context: 'clinic', tenantId: m.tenant_id, mfaState });
  if (mfaState === 'DONE') await audit({ actorId: result.user.id, tenantId: m.tenant_id, action: 'clinic.sign_in' });
  redirect(mfaState === 'DONE' ? '/clinic' : '/verify');
}

export async function adminSignIn(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await checkPassword(form);
  if ('state' in result) return result.state;
  const admin = await db().selectFrom('admins').select('user_id').where('user_id', '=', result.user.id).where('active', '=', true).executeTakeFirst();
  if (!admin) return { message: WRONG, values: typed(form) };
  await startSession({ userId: result.user.id, context: 'admin', mfaState: (await mfaEnabled(result.user.id)) ? 'VERIFY' : 'ENROLL' });
  redirect('/admin/verify');
}

async function pending(context: Context) {
  if (context === 'admin') {
    const admin = await pendingAdmin();
    if (!admin) redirect('/admin/sign-in');
    return { ...admin, tenantId: undefined };
  }
  const user = await pendingClinicUser();
  if (!user) redirect('/sign-in');
  return user;
}

/** A fresh session token is issued once the second step passes. */
async function finish(context: Context, who: { userId: string; tenantId?: string }) {
  await endSession(context);
  await startSession({ userId: who.userId, context, tenantId: who.tenantId, mfaState: 'DONE' });
  await audit({ actorId: who.userId, tenantId: who.tenantId, action: `${context}.sign_in`, metadata: { twoStep: true } });
}

async function verify(context: Context, form: FormData): Promise<ActionState> {
  const who = await pending(context);
  if (who.mfaState === 'DONE') return { message: 'Please sign in again.' };
  if (!(await allow('mfa', who.userId, 8, 900))) return { message: BUSY };
  if (!(await verifyMfa(who.userId, String(form.get('code') ?? '')))) return { message: 'That code is not right. Check the newest code in your app.' };
  await clearLimit('mfa', who.userId);
  await finish(context, who);
  redirect(context === 'admin' ? '/admin/clinics' : '/clinic');
}

export async function verifyAdmin(_: ActionState, form: FormData) {
  return verify('admin', form);
}
export async function verifyClinic(_: ActionState, form: FormData) {
  return verify('clinic', form);
}

/** First-time setup for admins, or a clinic user turning two-step sign-in on. Codes are shown once. */
async function enrol(context: Context, form: FormData): Promise<ActionState> {
  const who = await pending(context);
  if (who.mfaState === 'VERIFY') return { message: 'Please sign in again.' };
  if (!(await allow('mfa', who.userId, 8, 900))) return { message: BUSY };
  const codes = await confirmEnrolment(who.userId, String(form.get('code') ?? '').trim());
  if (!codes) return { message: 'That code is not right. Check the newest code in your app.' };
  await db()
    .updateTable('sessions')
    .set({ revoked_at: new Date() })
    .where('user_id', '=', who.userId)
    .where('id', '<>', who.sessionId)
    .where('revoked_at', 'is', null)
    .execute();
  // Updated in place: changing the cookie here would refresh the page and hide the codes.
  await db().updateTable('sessions').set({ mfa_state: 'DONE' }).where('id', '=', who.sessionId).execute();
  await audit({ actorId: who.userId, tenantId: who.tenantId, action: 'two_step.enabled' });
  if (who.mfaState === 'ENROLL') await audit({ actorId: who.userId, tenantId: who.tenantId, action: `${context}.sign_in`, metadata: { twoStep: true } });
  return { ok: true, codes };
}

export async function enrolAdmin(_: ActionState, form: FormData) {
  return enrol('admin', form);
}
export async function enrolClinic(_: ActionState, form: FormData) {
  return enrol('clinic', form);
}

export async function clinicSignOut() {
  await endSession('clinic');
  redirect('/sign-in');
}
export async function adminSignOut() {
  await endSession('admin');
  redirect('/admin/sign-in');
}

export async function register(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = registration.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: typed(form) };
  const ip = await clientIp();
  // Without a trusted proxy everyone looks the same, so one person must not use up the allowance.
  if (!(await allow('register', ip, ip === 'direct' ? 500 : 20, 3600))) return { message: 'Too many requests. Please try again later.', values: typed(form) };
  const { acceptTerms: _terms, password, ...data } = parsed.data;
  const password_hash = await hashPassword(password);
  // The reply is the same whether or not the email is known, so accounts cannot be discovered here.
  const known = await db().selectFrom('users').select('id').where('email', '=', data.email).executeTakeFirst();
  if (!known) {
    await db()
      .insertInto('registrations')
      .values({
        clinic_name: data.clinicName,
        owner_name: data.ownerName,
        email: data.email,
        mobile: data.mobile,
        address: data.address,
        password_hash,
        terms_version: legal.version,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }
  return { ok: true };
}

export async function joinClinic(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = acceptInvite.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: typed(form) };
  try {
    await accept(parsed.data);
  } catch (error) {
    if (error instanceof UserError) return { message: error.message, values: typed(form) };
    throw error;
  }
  redirect('/sign-in?joined=1');
}

/** The answer and the time it takes are the same for a known and an unknown email. */
export async function askForLink(_: ActionState, form: FormData): Promise<ActionState> {
  if (!mailReady()) return { message: 'Ask your manager for a new password link.' };
  const parsed = emailRule.safeParse(form.get('email'));
  if (!parsed.success) return { errors: { email: 'Enter a valid email address' }, values: typed(form) };
  const ip = await clientIp();
  const perPerson = await allow('forgot', parsed.data, 3, 3600);
  const perAddress = await allow('forgot-ip', ip, ip === 'direct' ? 500 : 20, 3600);
  if (perPerson && perAddress)
    after(() => emailLink(parsed.data).catch((error) => console.error('Reset email failed:', error instanceof Error ? error.message : error)));
  return { ok: true, message: 'If that email has an account, a link is on its way. Check your inbox and spam folder.' };
}

export async function saveNewPassword(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = resetPassword.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  let where: 'admin' | 'clinic';
  try {
    where = await choosePassword(parsed.data.token, parsed.data.password);
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  }
  redirect(where === 'admin' ? '/admin/sign-in?changed=1' : '/sign-in?changed=1');
}
