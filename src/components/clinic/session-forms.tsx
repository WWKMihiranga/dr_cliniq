'use client';
import { useActionState } from 'react';
import { addSession, editSession } from '@/app/clinic/desk-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Select, TextArea, Tick } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';

export function SessionForm({
  doctors,
  initial,
  editing,
}: {
  doctors?: { value: string; label: string }[];
  initial: Record<string, string>;
  editing?: boolean;
}) {
  const [state, run] = useActionState(editing ? editSession : addSession, { values: initial } as ActionState);
  return (
    <form action={run} className="panel grid max-w-2xl gap-5 p-pad" noValidate>
      {editing ? (
        <>
          <input type="hidden" name="id" value={initial.id} />
          <input type="hidden" name="version" value={initial.version} />
        </>
      ) : (
        <Select name="doctorId" label="Doctor" empty="Choose" options={doctors ?? []} state={state} />
      )}
      <Field name="date" label="Date" type="date" state={state} />
      <div className="grid grid-cols-2 gap-5">
        <Field name="startTime" label="Start" type="time" state={state} />
        <Field name="endTime" label="End" type="time" hint="Earlier than the start means the next day." state={state} />
        <Field name="capacity" label="Most patients" type="number" inputMode="numeric" min={1} state={state} />
        <Field name="minutesEach" label="Minutes each" type="number" inputMode="numeric" min={1} state={state} />
      </div>
      <Field name="location" label="Room (if any)" state={state} />
      <TextArea name="notes" label="Note for staff (if any)" state={state} />
      {state.errors?.told ? <Tick name="told" label="I will tell the booked patients about the new time" state={state} /> : null}
      <FormMessage state={state} />
      <Submit className="btn btn-primary w-full">{editing ? 'Save changes' : 'Add session'}</Submit>
    </form>
  );
}
