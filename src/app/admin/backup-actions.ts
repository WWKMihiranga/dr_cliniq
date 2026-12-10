'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionState } from '@/lib/action-state';
import { uuid } from '@/lib/validation';
import { confirmPassword, givePass } from '@/server/auth/pass';
import { doctorLink, doctorTwoStepOff, managerLink, managerTwoStepOff } from '@/server/auth/reset';
import { type AdminUser, requireAdmin } from '@/server/auth/session';
import { askForBackup, readyBackup, removeBackup } from '@/server/backup/backups';
import { UserError } from '@/server/errors';

async function run(form: FormData, work: (admin: AdminUser, id: string) => Promise<ActionState | undefined>): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(form.get('id'));
  if (!id.success) return { message: 'This item could not be found.' };
  try {
    return (await work(admin, id.data)) ?? { ok: true };
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  } finally {
    revalidatePath('/admin', 'layout');
  }
}

const note = z.string().trim().max(100, 'Use 100 characters or fewer').optional();
export async function backUpNow(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = note.safeParse(form.get('note') ?? undefined);
  if (!parsed.success) return { errors: { note: parsed.error.issues[0]?.message ?? '' } };
  try {
    await askForBackup(admin.userId, parsed.data || null);
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  }
  revalidatePath('/admin/backups');
  return { ok: true };
}

export async function deleteBackup(_: ActionState, form: FormData) {
  return run(form, async (admin, id) => {
    await removeBackup(admin.userId, id);
    return undefined;
  });
}

export async function downloadBackup(_: ActionState, form: FormData): Promise<ActionState> {
  return run(form, async (admin, id) => {
    const check = await confirmPassword(admin.userId, String(form.get('password') ?? ''));
    if (check === 'wait') return { message: 'Too many tries. Please wait 15 minutes.' };
    if (check === 'wrong') return { errors: { password: 'That password is not right' } };
    if (!(await readyBackup(id))) return { message: 'This backup is no longer there.' };
    return { ok: true, link: `/admin/backup-file/${id}?pass=${encodeURIComponent(givePass(admin.userId, id))}` };
  });
}

export async function passwordLinkForManager(_: ActionState, form: FormData) {
  return run(form, async (admin, id) => ({ ok: true, link: await managerLink(admin, id) }));
}

export async function endManagerTwoStep(_: ActionState, form: FormData) {
  return run(form, async (admin, id) => {
    await managerTwoStepOff(admin, id);
    return undefined;
  });
}

/** The id is the doctor's membership. Managers cannot do this for doctors. */
export async function passwordLinkForDoctor(_: ActionState, form: FormData) {
  return run(form, async (admin, id) => ({ ok: true, link: await doctorLink(admin, id) }));
}

export async function endDoctorTwoStep(_: ActionState, form: FormData) {
  return run(form, async (admin, id) => {
    await doctorTwoStepOff(admin, id);
    return undefined;
  });
}
