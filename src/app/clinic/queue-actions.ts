'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { type ActionState, typed } from '@/lib/action-state';
import { delay, smsSettings } from '@/lib/sms-validation';
import { clinicAction } from '@/server/action';
import { getSession } from '@/server/clinic/sessions';
import { assertMayRun } from '@/server/queue/access';
import { makeLink } from '@/server/queue/links';
import { callNext, checkIn, closeSession, moveEntry, moveSession } from '@/server/queue/queue';
import { retryMessage, saveSettings } from '@/server/sms/outbox';

type State = ActionState;
const DESK = ['MANAGER', 'RECEPTIONIST'] as const;
const QUEUE = ['MANAGER', 'RECEPTIONIST', 'DOCTOR'] as const;
const idOnly = z.object({ id: z.uuid() });
const refresh = () => revalidatePath('/clinic', 'layout');
const reason = z.string().trim().max(300, 'Use 300 characters or fewer').optional();

export async function arrived(_: State, form: FormData) {
  return clinicAction([...QUEUE], idOnly, form, async (user, { id }) => {
    await assertMayRun(user, { appointmentId: id });
    await checkIn(user, id);
    refresh();
  });
}
export async function nextPatient(_: State, form: FormData) {
  return clinicAction([...QUEUE], idOnly, form, async (user, { id }) => {
    await assertMayRun(user, { sessionId: id });
    await callNext(user, id);
    refresh();
  });
}
export async function queueStep(_: State, form: FormData) {
  return clinicAction(
    [...QUEUE],
    z.object({ id: z.uuid(), move: z.enum(['recall', 'start', 'finish', 'hold', 'skip', 'restore']), reason }),
    form,
    async (user, input) => {
      await assertMayRun(user, { entryId: input.id });
      await moveEntry(user, input.id, input.move, input.reason || undefined);
      refresh();
    },
  );
}
export async function sessionStep(_: State, form: FormData) {
  return clinicAction([...QUEUE], z.object({ id: z.uuid(), move: z.enum(['open', 'pause']), reason }), form, async (user, input) => {
    await assertMayRun(user, { sessionId: input.id });
    await moveSession(user, input.id, input.move, { reason: input.reason || undefined });
    refresh();
  });
}
export async function startQueue(_: State, form: FormData) {
  return clinicAction([...QUEUE], idOnly, form, async (user, { id }) => {
    await assertMayRun(user, { sessionId: id });
    // Someone else may have started it a moment ago: then there is nothing to do but go to the queue.
    if ((await getSession(user, id))?.status !== 'OPEN') await moveSession(user, id, 'open');
    refresh();
    redirect(`/clinic/sessions/${id}/queue`);
  });
}
export async function sessionLate(_: State, form: FormData) {
  return clinicAction([...QUEUE], delay, form, async (user, { id, ...extra }) => {
    await assertMayRun(user, { sessionId: id });
    await moveSession(user, id, 'delay', extra);
    refresh();
  });
}
export async function endQueue(_: State, form: FormData) {
  return clinicAction([...QUEUE], idOnly, form, async (user, { id }) => {
    await assertMayRun(user, { sessionId: id });
    await closeSession(user, id);
    refresh();
  });
}
export async function trackingLink(_: State, form: FormData) {
  return clinicAction([...DESK], idOnly, form, async (user, { id }) => ({ ok: true, link: await makeLink(user, id) }));
}
export async function saveSmsSettings(_: State, form: FormData) {
  return clinicAction(['MANAGER'], smsSettings, form, async (user, input) => {
    await saveSettings(user, input);
    refresh();
    return { ok: true, message: 'Saved.', values: typed(form) };
  });
}
export async function sendAgain(_: State, form: FormData) {
  return clinicAction(['MANAGER'], idOnly, form, async (user, { id }) => {
    await retryMessage(user, id);
    refresh();
  });
}
