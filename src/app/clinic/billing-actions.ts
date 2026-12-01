'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { ActionState } from '@/lib/action-state';
import { bill, billReason, billSettings, charge, clinicDetails, credit, patientNotice, payment, refund, service, serviceEdit } from '@/lib/billing-validation';
import type { ClinicRole } from '@/lib/roles';
import { clinicAction } from '@/server/action';
import { type ClinicUser, requireClinic } from '@/server/auth/session';
import { chargeBill, dropDraft, issueDraft, readBill, saveDraft, voidBill } from '@/server/billing/bills';
import { creditBill, giveBack, takePayment } from '@/server/billing/payments';
import { addService, editService, removeService, saveBillSettings, saveClinicDetails, savePatientNotice, showService } from '@/server/billing/settings';
import { UserError } from '@/server/errors';

type State = ActionState;
const TILL: ClinicRole[] = ['MANAGER', 'CASHIER'];
const MANAGER: ClinicRole[] = ['MANAGER'];
const idOnly = z.object({ id: z.uuid() });
const refresh = () => revalidatePath('/clinic', 'layout');

async function guarded<S extends z.ZodType, T>(rule: S, input: unknown, work: (user: ClinicUser, v: z.infer<S>) => Promise<T>): Promise<T | { error: string }> {
  const user = await requireClinic(...TILL);
  const parsed = rule.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Please check the bill.' };
  try {
    return await work(user, parsed.data);
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

/** The page is not redrawn, so the receipt stays in view until the cashier moves on. */
export async function chargeNow(input: z.input<typeof charge>) {
  return guarded(charge, input, async (user, v) => {
    const done = await chargeBill(user, v);
    const b = await readBill(user, done.id);
    return { ...done, number: b?.invoice_number ?? '', receipt: b?.payments.find((p) => p.id === done.paymentId)?.receipt_number ?? '' };
  });
}

export async function keepForLater(input: z.input<typeof bill>) {
  const done = await guarded(bill, input, async (user, v) => ({ id: await saveDraft(user, v) }));
  if ('error' in done) return done;
  refresh();
  redirect(`/clinic/bills/${done.id}`);
}

export async function issueBill(_: State, form: FormData) {
  return clinicAction(TILL, idOnly, form, async (user, { id }) => {
    await issueDraft(user, id);
    refresh();
    return { ok: true };
  });
}

export async function deleteDraft(_: State, form: FormData) {
  return clinicAction(TILL, idOnly, form, async (user, { id }) => {
    await dropDraft(user, id);
    refresh();
    redirect('/clinic/bills');
  });
}

export async function cancelBill(_: State, form: FormData) {
  return clinicAction(MANAGER, billReason, form, async (user, v) => {
    await voidBill(user, v.id, v.reason);
    refresh();
    return { ok: true };
  });
}

export async function payBill(_: State, form: FormData) {
  return clinicAction(TILL, payment, form, async (user, v) => {
    await takePayment(user, v);
    refresh();
    return { ok: true };
  });
}

export async function refundPayment(_: State, form: FormData) {
  return clinicAction(MANAGER, refund, form, async (user, v) => {
    await giveBack(user, v);
    refresh();
    return { ok: true };
  });
}

export async function creditNote(_: State, form: FormData) {
  return clinicAction(MANAGER, credit, form, async (user, v) => {
    await creditBill(user, v);
    refresh();
    return { ok: true };
  });
}

export async function storeDetails(_: State, form: FormData) {
  return clinicAction(MANAGER, clinicDetails, form, async (user, v) => {
    await saveClinicDetails(user, v);
    refresh();
    return { ok: true, message: 'Saved.' };
  });
}

export async function storePatientNotice(_: State, form: FormData) {
  return clinicAction(MANAGER, patientNotice, form, async (user, v) => {
    await savePatientNotice(user, v);
    refresh();
    return { ok: true, message: 'Saved.' };
  });
}

export async function storeBillSettings(_: State, form: FormData) {
  return clinicAction(MANAGER, billSettings, form, async (user, v) => {
    await saveBillSettings(user, v);
    refresh();
    return { ok: true, message: 'Saved.' };
  });
}

export async function createService(_: State, form: FormData) {
  return clinicAction(MANAGER, service, form, async (user, v) => {
    await addService(user, v);
    refresh();
    redirect('/clinic/settings/prices');
  });
}

export async function changeService(_: State, form: FormData) {
  return clinicAction(MANAGER, serviceEdit, form, async (user, v) => {
    await editService(user, v);
    refresh();
    redirect('/clinic/settings/prices');
  });
}

export async function hideService(_: State, form: FormData) {
  return clinicAction(MANAGER, idOnly, form, async (user, { id }) => {
    await removeService(user, id);
    refresh();
    redirect('/clinic/settings/prices');
  });
}

export async function unhideService(_: State, form: FormData) {
  return clinicAction(MANAGER, idOnly, form, async (user, { id }) => {
    await showService(user, id);
    refresh();
    return { ok: true };
  });
}
