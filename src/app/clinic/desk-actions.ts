'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { z } from 'zod';
import { type ActionState, typed } from '@/lib/action-state';
import {
  booking,
  doctor,
  doctorEdit,
  doctorInvite,
  move,
  patient,
  patientVersion,
  schedule,
  scheduleExtend,
  scheduleResize,
  session,
  sessionEdit,
  withReason,
} from '@/lib/clinic-validation';
import { showDay } from '@/lib/time';
import { clinicAction } from '@/server/action';
import { cancelBooking, createBooking, moveBooking } from '@/server/clinic/bookings';
import { createDoctor, deactivateDoctor, inviteDoctor, reactivateDoctor, reviewCredentials, updateDoctor } from '@/server/clinic/doctors';
import { closePatient, createPatient, PossibleDuplicate, reopenPatient, updatePatient } from '@/server/clinic/patients';
import { createSchedule, extendSchedule, type Made, resizeSchedule, startSchedule, stopSchedule } from '@/server/clinic/schedules';
import { cancelSession, createSession, updateSession } from '@/server/clinic/sessions';
import { UserError } from '@/server/errors';
import { sendMail } from '@/server/mail';
import { checkIn } from '@/server/queue/queue';

type State = ActionState;
const idOnly = z.object({ id: z.uuid() });
const refresh = () => revalidatePath('/clinic', 'layout');
const few = (dates: string[]) => `${dates.slice(0, 3).map(showDay).join('; ')}${dates.length > 3 ? ` and ${dates.length - 3} more` : ''}`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const madeText = (m: Made) => `${count(m.created, 'session')} added.${m.clashes.length ? ` Left out because the doctor is busy: ${few(m.clashes)}.` : ''}`;

// Doctors
export async function addDoctor(_: State, form: FormData) {
  return clinicAction(['MANAGER'], doctor, form, async (user, input) => {
    const id = await createDoctor(user, input);
    refresh();
    redirect(`/clinic/doctors/${id}`);
  });
}
export async function editDoctor(_: State, form: FormData) {
  return clinicAction(['MANAGER'], doctorEdit, form, async (user, input) => {
    const recheck = await updateDoctor(user, input);
    refresh();
    redirect(`/clinic/doctors/${input.id}${recheck ? '?recheck=1' : ''}`);
  });
}
export async function turnOffDoctor(_: State, form: FormData) {
  return clinicAction(['MANAGER'], idOnly, form, async (user, { id }) => {
    await deactivateDoctor(user, id);
    refresh();
  });
}
export async function turnOnDoctor(_: State, form: FormData) {
  return clinicAction(['MANAGER'], idOnly, form, async (user, { id }) => {
    await reactivateDoctor(user, id);
    refresh();
  });
}
export async function reviewDoctor(_: State, form: FormData) {
  return clinicAction(['MANAGER'], z.object({ id: z.uuid(), status: z.enum(['PENDING_REVIEW', 'VERIFIED', 'SUSPENDED']) }), form, async (user, input) => {
    await reviewCredentials(user, input.id, input.status);
    refresh();
  });
}
export async function sendDoctorInvite(_: State, form: FormData) {
  return clinicAction(['MANAGER'], doctorInvite, form, async (user, input) => {
    const link = await inviteDoctor(user, input.id, input.email);
    after(() =>
      sendMail(
        input.email,
        `Join ${user.clinicName}`,
        `Hello,\n\n${user.name} invited you to join ${user.clinicName} as a doctor. Open this link to make your account. It works once, for 48 hours.\n\n${link}`,
      ),
    );
    refresh();
    return { ok: true, link, message: input.email };
  });
}

// Weekly schedules
export async function addSchedule(_: State, form: FormData) {
  return clinicAction(['MANAGER'], schedule, form, async (user, input) => {
    const made = await createSchedule(user, input);
    refresh();
    return { ok: true, message: `Saved. ${madeText(made)}` };
  });
}
export async function pauseSchedule(_: State, form: FormData) {
  return clinicAction(['MANAGER'], withReason, form, async (user, { id, reason }) => {
    await stopSchedule(user, id, reason);
    refresh();
  });
}
export async function resumeSchedule(_: State, form: FormData) {
  return clinicAction(['MANAGER'], idOnly, form, async (user, { id }) => {
    await startSchedule(user, id);
    refresh();
  });
}
export async function moreSessions(_: State, form: FormData) {
  return clinicAction(['MANAGER'], scheduleExtend, form, async (user, input) => {
    const made = await extendSchedule(user, input.id, input.horizon);
    refresh();
    return { ok: true, values: typed(form), message: `${madeText(made)} Sessions now run to ${showDay(made.through)}.` };
  });
}
export async function changeSize(_: State, form: FormData) {
  return clinicAction(['MANAGER'], scheduleResize, form, async (user, input) => {
    const r = await resizeSchedule(user, input);
    refresh();
    return {
      ok: true,
      values: typed(form),
      message: `${count(r.updated, 'upcoming session')} changed.${r.skipped.length ? ` Not changed, because they do not fit or have more patients booked: ${few(r.skipped)}.` : ''}`,
    };
  });
}

// Sessions
export async function addSession(_: State, form: FormData) {
  return clinicAction(['MANAGER'], session, form, async (user, input) => {
    const id = await createSession(user, input);
    refresh();
    redirect(`/clinic/sessions/${id}`);
  });
}
export async function editSession(_: State, form: FormData) {
  return clinicAction(['MANAGER'], sessionEdit, form, async (user, input) => {
    await updateSession(user, input);
    refresh();
    redirect(`/clinic/sessions/${input.id}`);
  });
}
export async function dropSession(_: State, form: FormData) {
  return clinicAction(['MANAGER'], withReason, form, async (user, { id, reason }) => {
    await cancelSession(user, id, reason);
    refresh();
  });
}

// Patients
const DESK = ['MANAGER', 'RECEPTIONIST'] as const;
export async function addPatient(_: State, form: FormData): Promise<State> {
  const then = z.object({ key: z.uuid(), after: z.literal('book').optional(), session: z.uuid().optional() });
  return clinicAction([...DESK], patient.and(then), form, async (user, input) => {
    let id: string;
    try {
      id = await createPatient(user, input, input.key);
    } catch (error) {
      if (error instanceof PossibleDuplicate) return { matches: error.matches, values: typed(form) };
      throw error;
    }
    refresh();
    // Back to the booking, with any time already chosen there.
    redirect(input.after === 'book' ? `/clinic/bookings/new?patient=${id}${input.session ? `&session=${input.session}` : ''}` : `/clinic/patients/${id}`);
  });
}
export async function editPatient(_: State, form: FormData) {
  return clinicAction([...DESK], patient.and(patientVersion), form, async (user, input) => {
    await updatePatient(user, input.id, input.version, input);
    refresh();
    redirect(`/clinic/patients/${input.id}`);
  });
}
export async function shutPatient(_: State, form: FormData) {
  return clinicAction([...DESK], withReason, form, async (user, { id, reason }) => {
    await closePatient(user, id, reason);
    refresh();
  });
}
export async function openPatient(_: State, form: FormData) {
  return clinicAction([...DESK], idOnly, form, async (user, { id }) => {
    await reopenPatient(user, id);
    refresh();
  });
}

// Bookings
export async function book(_: State, form: FormData) {
  return clinicAction([...DESK], booking, form, async (user, input) => {
    const id = await createBooking(user, input);
    // Someone who walked in is already here. On another day it simply stays booked.
    if (input.source === 'WALK_IN') await checkIn(user, id).catch((error) => (error instanceof UserError ? undefined : Promise.reject(error)));
    refresh();
    redirect(`/clinic/bookings/${id}?new=1`);
  });
}
export async function dropBooking(_: State, form: FormData) {
  return clinicAction([...DESK], withReason, form, async (user, { id, reason }) => {
    await cancelBooking(user, id, reason);
    refresh();
  });
}
export async function changeBooking(_: State, form: FormData) {
  return clinicAction([...DESK], move, form, async (user, input) => {
    const id = await moveBooking(user, input);
    refresh();
    redirect(`/clinic/bookings/${id}?new=1`);
  });
}
