'use client';
import { Check, Copy } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { addDoctor, addSchedule, changeSize, editDoctor, moreSessions, sendDoctorInvite } from '@/app/clinic/desk-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Choices, Select, Tick } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';

type Item = { id: string; name: string };
const options = (items: Item[]) => items.map((i) => ({ value: i.id, label: i.name }));

export function DoctorForm({
  specializations,
  qualifications,
  initial,
}: {
  specializations: Item[];
  qualifications: Item[];
  initial?: Record<string, string>;
}) {
  const [state, run] = useActionState(initial ? editDoctor : addDoctor, { values: initial } as ActionState);
  return (
    <form action={run} className="panel grid max-w-2xl gap-5 p-pad" noValidate>
      {initial ? (
        <>
          <input type="hidden" name="id" value={initial.id} />
          <input type="hidden" name="version" value={initial.version} />
        </>
      ) : null}
      <Field name="fullName" label="Full name" state={state} />
      <Field name="displayName" label="Name patients see" hint="For example, Dr N. Perera. Leave empty to use the full name." state={state} />
      <Field
        name="councilNumber"
        label="SLMC registration number"
        hint={
          initial?.checked
            ? 'If you change it, check their papers again. They cannot sign until you do.'
            : 'Printed on prescriptions once you mark their papers as checked.'
        }
        autoComplete="off"
        state={state}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Select name="specializationId" label="Specialization" empty="Choose" options={options(specializations)} state={state} />
        <Select name="qualificationId" label="Qualification" empty="Choose" options={options(qualifications)} state={state} />
        <Field name="contactNumber" label="Mobile number" type="tel" inputMode="tel" country="+94" placeholder="77 123 4567" state={state} />
        <Field name="email" label="Email (if any)" type="email" inputMode="email" state={state} />
      </div>
      {state.errors?.confirmDuplicate ? <Tick name="confirmDuplicate" label="This is a different person" state={state} /> : null}
      <FormMessage state={state} />
      <Submit className="btn btn-primary sm:justify-self-start">{initial ? 'Save changes' : 'Add doctor'}</Submit>
    </form>
  );
}

export function DoctorInvite({ id, email }: { id: string; email?: string }) {
  const [state, run] = useActionState(sendDoctorInvite, { values: { email: email ?? '' } } as ActionState);
  const [copied, setCopied] = useState('');
  return (
    <form action={run} className="mt-3 grid gap-4" noValidate>
      <input type="hidden" name="id" value={id} />
      <Field name="email" label="Their email" type="email" inputMode="email" state={state} />
      {state.link ? (
        <div role="status" className="grid gap-2 border-s-4 border-success ps-4">
          <p>Send this link to {state.message}. It works once, for 48 hours.</p>
          <code data-testid="invite-link" className="text-sm break-all">
            {state.link}
          </code>
          <button
            type="button"
            className="btn btn-plain justify-self-start"
            onClick={() =>
              navigator.clipboard.writeText(state.link ?? '').then(
                () => setCopied(state.link ?? ''),
                () => {},
              )
            }
          >
            {copied === state.link ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied === state.link ? 'Copied' : 'Copy link'}
          </button>
        </div>
      ) : (
        <FormMessage state={state} />
      )}
      <Submit className="btn btn-plain justify-self-start" pending="Creating link">
        Create invite link
      </Submit>
    </form>
  );
}

const DAYS = [
  ['1', 'Monday'],
  ['2', 'Tuesday'],
  ['3', 'Wednesday'],
  ['4', 'Thursday'],
  ['5', 'Friday'],
  ['6', 'Saturday'],
  ['0', 'Sunday'],
].map(([value, label]) => ({ value: value as string, label: label as string }));

export function ScheduleForm({ doctorId, today }: { doctorId: string; today: string }) {
  const [state, run] = useActionState(addSchedule, {
    values: { from: today, capacity: '20', minutesEach: '10', startTime: '09:00', endTime: '13:00', horizon: '90' },
  } as ActionState);
  if (state.ok) {
    return (
      <div role="status" className="panel grid max-w-2xl justify-items-start gap-4 p-pad">
        <p>{state.message}</p>
        <Link href={`/clinic/doctors/${doctorId}`} className="btn btn-primary">
          Done
        </Link>
      </div>
    );
  }
  return (
    <form action={run} className="panel grid max-w-2xl gap-6 p-pad" noValidate>
      <input type="hidden" name="doctorId" value={doctorId} />
      <Choices name="days" label="Which days?" options={DAYS} multiple columns="grid-cols-2 sm:grid-cols-4" state={state} />
      <div className="grid grid-cols-2 gap-5">
        <Field name="startTime" label="Start" type="time" state={state} />
        <Field name="endTime" label="End" type="time" state={state} />
        <Field name="capacity" label="Most patients" type="number" inputMode="numeric" min={1} state={state} />
        <Field name="minutesEach" label="Minutes each" type="number" inputMode="numeric" min={1} state={state} />
        <Field name="from" label="First day" type="date" state={state} />
        <Field name="until" label="Last day (if any)" type="date" state={state} />
      </div>
      <Select
        name="horizon"
        label="Make sessions for the next"
        options={[
          ['30', '1 month'],
          ['90', '3 months'],
          ['180', '6 months'],
          ['365', '1 year'],
        ].map(([value, label]) => ({ value: value as string, label: label as string }))}
        state={state}
      />
      <FormMessage state={state} />
      <Submit className="btn btn-primary sm:justify-self-start" pending="Making sessions">
        Save schedule
      </Submit>
    </form>
  );
}

export function ResizeForm({ id, capacity, minutes }: { id: string; capacity: number; minutes: number }) {
  const [state, run] = useActionState(changeSize, { values: { capacity: String(capacity), minutesEach: String(minutes) } } as ActionState);
  return (
    <form action={run} className="grid gap-3" noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="grid grid-cols-2 gap-4">
        <Field name="capacity" id={`capacity-${id}`} label="Most patients" type="number" inputMode="numeric" min={1} state={state} />
        <Field name="minutesEach" id={`minutes-${id}`} label="Minutes each" type="number" inputMode="numeric" min={1} state={state} />
      </div>
      <FormMessage state={state} />
      <Submit className="btn btn-plain justify-self-start">Change all upcoming</Submit>
    </form>
  );
}

export function ExtendForm({ id }: { id: string }) {
  const [state, run] = useActionState(moreSessions, { values: { horizon: '30' } } as ActionState);
  return (
    <form action={run} className="grid gap-3" noValidate>
      <input type="hidden" name="id" value={id} />
      <Field name="horizon" id={`horizon-${id}`} label="Add more days" type="number" inputMode="numeric" min={1} max={180} state={state} />
      <FormMessage state={state} />
      <Submit className="btn btn-plain justify-self-start">Add sessions</Submit>
    </form>
  );
}
