'use client';
import { useActionState } from 'react';
import { book, changeBooking } from '@/app/clinic/desk-actions';
import { FormMessage, Submit } from '@/components/ui/form';
import { Choices, TextArea } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';

export function BookForm({ patientId, sessionId, formKey }: { patientId: string; sessionId: string; formKey: string }) {
  const [state, run] = useActionState(book, { values: { source: 'PHONE' } } as ActionState);
  return (
    <form action={run} className="mt-6 grid gap-5" noValidate>
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="key" value={formKey} />
      <Choices
        name="source"
        label="How did they book?"
        options={[
          { value: 'PHONE', label: 'Phone call' },
          { value: 'WALK_IN', label: 'Walked in' },
        ]}
        state={state}
      />
      <TextArea name="notes" label="Note for staff (if any)" state={state} />
      <FormMessage state={state} />
      <Submit pending="Booking">Book now</Submit>
    </form>
  );
}

export function MoveForm({ id, sessionId, formKey }: { id: string; sessionId: string; formKey: string }) {
  const [state, run] = useActionState(changeBooking, {} as ActionState);
  return (
    <form action={run} className="mt-6 grid gap-5" noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="key" value={formKey} />
      <TextArea name="reason" label="Why? (if any)" state={state} />
      {state.errors?.sessionId ? <p className="font-semibold text-error">{state.errors.sessionId}</p> : null}
      <FormMessage state={state} />
      <Submit pending="Moving">Move booking</Submit>
    </form>
  );
}
