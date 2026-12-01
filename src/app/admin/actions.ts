'use server';
import { revalidatePath } from 'next/cache';
import { type ActionState, typed } from '@/lib/action-state';
import { gateway } from '@/lib/sms-validation';
import { catalogItem, fieldErrors, rejection, uuid } from '@/lib/validation';
import { audit } from '@/server/audit';
import { requireAdmin } from '@/server/auth/session';
import { db } from '@/server/db';
import { approveRegistration, rejectRegistration, retryProvisioning, setClinicStatus, UserError } from '@/server/platform/clinics';
import { saveGateway, setClinicSms, testGateway } from '@/server/sms/gateway';

async function run(form: FormData, work: (id: string, adminId: string) => Promise<void>): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(form.get('id'));
  if (!id.success) return { message: 'This item could not be found.' };
  try {
    await work(id.data, admin.userId);
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  } finally {
    revalidatePath('/admin', 'layout');
  }
  return { ok: true };
}

export async function approve(_: ActionState, form: FormData) {
  return run(form, approveRegistration);
}
export async function retrySetup(_: ActionState, form: FormData) {
  return run(form, retryProvisioning);
}
export async function suspend(_: ActionState, form: FormData) {
  return run(form, (id, admin) => setClinicStatus(id, 'SUSPENDED', admin));
}
export async function reactivate(_: ActionState, form: FormData) {
  return run(form, (id, admin) => setClinicStatus(id, 'ACTIVE', admin));
}
export async function reject(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = rejection.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: Object.values(fieldErrors(parsed.error))[0] };
  return run(form, (id, admin) => rejectRegistration(id, admin, parsed.data.reason));
}

export async function addCatalogItem(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = catalogItem.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: typed(form) };
  const row = await db()
    .insertInto('catalog_items')
    .values(parsed.data)
    .onConflict((oc) => oc.doNothing())
    .returning('id')
    .executeTakeFirst();
  if (!row) return { errors: { name: 'This is already in the list' }, values: typed(form) };
  await audit({ actorId: admin.userId, action: 'list.added', targetType: parsed.data.kind, targetId: row.id });
  revalidatePath('/admin/lists');
  return { ok: true, message: `${parsed.data.name} added.` };
}

export async function toggleCatalogItem(form: FormData) {
  const admin = await requireAdmin();
  const id = uuid.parse(form.get('id'));
  const active = form.get('active') === 'true';
  await db().updateTable('catalog_items').set({ active }).where('id', '=', id).execute();
  await audit({ actorId: admin.userId, action: active ? 'list.shown' : 'list.hidden', targetId: id });
  revalidatePath('/admin/lists');
}

export async function renameCatalogItem(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(form.get('id'));
  const name = catalogItem.shape.name.safeParse(form.get('name'));
  if (!id.success) return { message: 'This item could not be found.' };
  if (!name.success) return { errors: { name: name.error.issues[0]?.message ?? '' }, values: typed(form) };
  try {
    await db().updateTable('catalog_items').set({ name: name.data }).where('id', '=', id.data).execute();
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return { errors: { name: 'This is already in the list' }, values: typed(form) };
    throw error;
  }
  await audit({ actorId: admin.userId, action: 'list.renamed', targetId: id.data, metadata: { name: name.data } });
  revalidatePath('/admin/lists');
  return { ok: true };
}

export async function saveSmsGateway(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = gateway.safeParse(Object.fromEntries(form));
  const keep = typed(form);
  delete keep.apiKey;
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values: keep };
  try {
    await saveGateway(admin.userId, parsed.data);
  } catch (error) {
    if (error instanceof UserError) return { errors: { [error.field ?? 'mode']: error.message }, values: keep };
    throw error;
  }
  revalidatePath('/admin', 'layout');
  return { ok: true, message: 'Saved.', values: keep };
}

export async function testSmsGateway(_: ActionState): Promise<ActionState> {
  await requireAdmin();
  try {
    return await testGateway();
  } catch (error) {
    if (error instanceof UserError) return { message: error.message };
    throw error;
  }
}

export async function switchClinicSms(_: ActionState, form: FormData) {
  return run(form, (id, admin) => setClinicSms(admin, id, form.get('on') === 'true'));
}
