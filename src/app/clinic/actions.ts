'use server';
import { revalidatePath } from 'next/cache';
import { type ActionState, typed } from '@/lib/action-state';
import { fieldErrors, staffInvite, uuid } from '@/lib/validation';
import { audit } from '@/server/audit';
import { disableMfa } from '@/server/auth/mfa';
import { verifyPassword } from '@/server/auth/password';
import { allow } from '@/server/auth/rate-limit';
import { requireClinic } from '@/server/auth/session';
import { db } from '@/server/db';
import { UserError } from '@/server/platform/clinics';
import { cancelInvite, invite, setStaffActive } from '@/server/platform/staff';

export async function inviteStaff(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireClinic('MANAGER');
  const parsed = staffInvite.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: typed(form) };
  try {
    const link = await invite(user, parsed.data);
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
  if (!(await allow('two-step-off', user.userId, 5, 900))) return { message: 'Too many tries. Please wait 15 minutes.' };
  const row = await db().selectFrom('users').select('password_hash').where('id', '=', user.userId).executeTakeFirstOrThrow();
  if (!(await verifyPassword(row.password_hash, String(form.get('password') ?? '')))) return { errors: { password: 'That password is not right' } };
  await disableMfa(user.userId);
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'two_step.disabled' });
  revalidatePath('/clinic/account');
  return { ok: true };
}
