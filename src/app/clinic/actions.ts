'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { type ActionState, typed } from '@/lib/action-state';
import { fieldErrors, newPassword, staffInvite, uuid } from '@/lib/validation';
import { audit } from '@/server/audit';
import { disableMfa, verifyMfa } from '@/server/auth/mfa';
import { confirmPassword, givePass } from '@/server/auth/pass';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import { checkCode, codeSource, emailCode } from '@/server/auth/password-code';
import { allow } from '@/server/auth/rate-limit';
import { staffLink, staffTwoStepOff } from '@/server/auth/reset';
import { requireClinic } from '@/server/auth/session';
import { db } from '@/server/db';
import { sendMail } from '@/server/mail';
import { UserError } from '@/server/platform/clinics';
import { cancelInvite, invite, setStaffActive } from '@/server/platform/staff';

export async function inviteStaff(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireClinic('MANAGER');
  const parsed = staffInvite.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: typed(form) };
  try {
    const link = await invite(user, parsed.data);
    after(() =>
      sendMail(
        parsed.data.email,
        `Join ${user.clinicName}`,
        `Hello,\n\n${user.name} invited you to join ${user.clinicName}. Open this link to make your account. It works once, for 48 hours.\n\n${link}`,
      ),
    );
    revalidatePath('/clinic/staff');
    return { ok: true, link, message: parsed.data.email };
  } catch (error) {
    if (error instanceof UserError) return { errors: { email: error.message }, values: typed(form) };
    throw error;
  }
}

async function change(form: FormData, work: (user: Awaited<ReturnType<typeof requireClinic>>, id: string) => Promise<void>): Promise<ActionState> {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse(form.get('id'));
  if (!id.success) return { message: 'This item could not be found.' };
  try {
    await work(user, id.data);
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  }
  revalidatePath('/clinic/staff');
  return { ok: true };
}

export async function removeStaff(_: ActionState, form: FormData) {
  return change(form, (user, id) => setStaffActive(user, id, false));
}
export async function restoreStaff(_: ActionState, form: FormData) {
  return change(form, (user, id) => setStaffActive(user, id, true));
}
export async function withdrawInvite(_: ActionState, form: FormData) {
  return change(form, cancelInvite);
}

export async function turnOffTwoStep(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireClinic();
  if (user.role === 'MANAGER') return { message: 'Managers must keep two-step sign in on.' };
  if (!(await allow('two-step-off', user.userId, 5, 900))) return { message: 'Too many tries. Please wait 15 minutes.' };
  const row = await db().selectFrom('users').select('password_hash').where('id', '=', user.userId).executeTakeFirstOrThrow();
  if (!(await verifyPassword(row.password_hash, String(form.get('password') ?? '')))) return { errors: { password: 'That password is not right' } };
  if (!(await verifyMfa(user.userId, String(form.get('code') ?? ''))))
    return { errors: { code: 'That code is not right. Check the newest code in your app.' } };
  await disableMfa(user.userId);
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'two_step.disabled' });
  revalidatePath('/clinic/account');
  return { ok: true };
}

export async function passwordLink(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireClinic('MANAGER');
  const id = uuid.safeParse(form.get('id'));
  if (!id.success) return { message: 'This item could not be found.' };
  try {
    return { ok: true, link: await staffLink(user, id.data) };
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  }
}
export async function endStaffTwoStep(_: ActionState, form: FormData) {
  return change(form, staffTwoStepOff);
}

/** k•••@example.com: enough to know which inbox, not enough to read out. */
const maskEmail = (email: string) => email.replace(/^(.)[^@]*/, '$1•••');

export async function changePassword(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireClinic();
  const parsed = newPassword.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const check = await confirmPassword(user.userId, parsed.data.current);
  if (check === 'wait') return { message: 'Too many tries. Please wait 15 minutes.' };
  if (check === 'wrong') return { errors: { current: 'That password is not right' } };
  // A one-time code as well, from the authenticator app or by email. Without either, the password alone is enough, as before.
  const from = await codeSource(user.userId);
  if (from) {
    const code = String(form.get('code') ?? '').trim();
    if (!code || form.get('resend')) {
      if (from === 'app') return { codeFrom: from, message: 'Enter the 6-digit code from your authenticator app.' };
      const sent = await emailCode(user.userId, user.email, user.name);
      if (sent === 'wait') return { codeFrom: from, message: 'Too many codes asked for. Please wait an hour.' };
      if (sent === 'failed') return { message: 'We could not send the email. Please try again in a few minutes.' };
      return { codeFrom: from, message: `We emailed a 6-digit code to ${maskEmail(user.email)}. It works for 10 minutes.` };
    }
    if (!(await checkCode(user.userId, from, code))) return { codeFrom: from, errors: { code: 'That code is not right, or it has run out' } };
  }
  await db()
    .updateTable('users')
    .set({ password_hash: await hashPassword(parsed.data.password), updated_at: new Date() })
    .where('id', '=', user.userId)
    .execute();
  // Every other device has to sign in again.
  await db()
    .updateTable('sessions')
    .set({ revoked_at: new Date() })
    .where('user_id', '=', user.userId)
    .where('id', '<>', user.sessionId)
    .where('revoked_at', 'is', null)
    .execute();
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'password.changed', targetType: 'user', targetId: user.userId });
  return { ok: true, message: 'Your password was changed. Other devices were signed out.' };
}

export async function downloadClinic(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireClinic('MANAGER');
  const check = await confirmPassword(user.userId, String(form.get('password') ?? ''));
  if (check === 'wait') return { message: 'Too many tries. Please wait 15 minutes.' };
  if (check === 'wrong') return { errors: { password: 'That password is not right' } };
  return { ok: true, link: `/clinic/settings/backup/file?pass=${encodeURIComponent(givePass(user.userId, user.tenantId))}` };
}
