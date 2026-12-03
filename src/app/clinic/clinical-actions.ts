'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { type ActionState, typed } from '@/lib/action-state';
import { withReason } from '@/lib/clinic-validation';
import { addendum, allergy, type Draft, draft, historyNote, prescriptionDraft, vitals } from '@/lib/clinical-validation';
import { clinicAction } from '@/server/action';
import { requireDoctor } from '@/server/clinic/access';
import { addAllergy, addLongTermNote, confirmNoAllergies, removeAllergy } from '@/server/clinical/background';
import {
  addLaterNote,
  addReadings,
  dropDraft,
  openPrescription,
  savePrescription,
  saveVisit,
  signVisit,
  startVisit,
  voidPrescription,
} from '@/server/clinical/visits';
import { UserError } from '@/server/errors';

type State = ActionState;
type Saved = { version: number } | { error: string; allergy?: boolean };
const idOnly = z.object({ id: z.uuid() });
const refresh = () => revalidatePath('/clinic', 'layout');

async function doctorAction<S extends z.ZodType>(
  rule: S,
  form: FormData,
  work: (who: Awaited<ReturnType<typeof requireDoctor>>, input: z.infer<S>) => Promise<State | undefined>,
) {
  return clinicAction(['DOCTOR'], rule, form, async (_user, input) => work(await requireDoctor(), input));
}

export async function seePatient(_: State, form: FormData) {
  return doctorAction(idOnly, form, async ({ user, doctor }, { id }) => {
    const visit = await startVisit(user, doctor, id);
    refresh();
    redirect(`/clinic/visits/${visit}`);
  });
}

async function guarded(work: () => Promise<number>): Promise<Saved> {
  try {
    return { version: await work() };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message, allergy: error.field === 'allergy' };
    throw error;
  }
}

/** Saves while typing. Nothing on the page is redrawn. */
export async function saveNotes(input: Draft): Promise<Saved> {
  const { user, doctor } = await requireDoctor();
  const parsed = draft.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Please check what you typed.' };
  return guarded(() => saveVisit(user, doctor, parsed.data));
}

export async function signNotes(input: Draft): Promise<{ error: string; allergy?: boolean }> {
  const { user, doctor } = await requireDoctor();
  const parsed = draft.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Please check what you typed.' };
  try {
    await signVisit(user, doctor, parsed.data);
  } catch (error) {
    if (error instanceof UserError) return { error: error.message, allergy: error.field === 'allergy' };
    throw error;
  }
  refresh();
  redirect(`/clinic/visits/${parsed.data.id}?signed=1`);
}

export async function saveRx(input: z.input<typeof prescriptionDraft>): Promise<Saved> {
  const { user, doctor } = await requireDoctor();
  const parsed = prescriptionDraft.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Please check what you typed.' };
  return guarded(() => savePrescription(user, doctor, parsed.data, false));
}
export async function signRxNow(input: z.input<typeof prescriptionDraft>): Promise<Saved> {
  const { user, doctor } = await requireDoctor();
  const parsed = prescriptionDraft.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Please check what you typed.' };
  const done = await guarded(() => savePrescription(user, doctor, parsed.data, true));
  if ('version' in done) refresh();
  return done;
}

export async function recordReadings(_: State, form: FormData) {
  return doctorAction(vitals, form, async ({ user, doctor }, input) => {
    await addReadings(user, doctor, input);
    revalidatePath(`/clinic/visits/${input.id}`);
    return { ok: true, message: 'Readings saved.' };
  });
}
export async function writeLaterNote(_: State, form: FormData) {
  return doctorAction(addendum, form, async ({ user, doctor }, input) => {
    await addLaterNote(user, doctor, input);
    refresh();
    return { ok: true, message: 'Note added.' };
  });
}
export async function startPrescription(_: State, form: FormData) {
  return doctorAction(idOnly, form, async ({ user, doctor }, { id }) => {
    await openPrescription(user, doctor, id);
    refresh();
  });
}
export async function discardPrescription(_: State, form: FormData) {
  return doctorAction(idOnly, form, async ({ user, doctor }, { id }) => {
    await dropDraft(user, doctor, id);
    refresh();
  });
}
export async function cancelPrescription(_: State, form: FormData) {
  return doctorAction(withReason, form, async ({ user, doctor }, { id, reason }) => {
    await voidPrescription(user, doctor, id, reason);
    refresh();
  });
}
export async function recordAllergy(_: State, form: FormData) {
  return doctorAction(allergy, form, async ({ user }, input) => {
    await addAllergy(user, input);
    refresh();
    return { ok: true };
  });
}
export async function deleteAllergy(_: State, form: FormData) {
  return doctorAction(withReason, form, async ({ user }, { id, reason }) => {
    await removeAllergy(user, id, reason);
    refresh();
  });
}
export async function noAllergies(_: State, form: FormData) {
  return doctorAction(idOnly, form, async ({ user }, { id }) => {
    await confirmNoAllergies(user, id);
    refresh();
  });
}
export async function writeHistory(_: State, form: FormData) {
  return doctorAction(historyNote, form, async ({ user }, input) => {
    await addLongTermNote(user, input);
    refresh();
    return { ok: true, message: 'Added.', values: { ...typed(form), summary: '' } };
  });
}
