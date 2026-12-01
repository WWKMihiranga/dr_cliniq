'use client';
import { useActionState } from 'react';
import { writeHistory, writeLaterNote } from '@/app/clinic/clinical-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Select, TextArea } from '@/components/ui/inputs';
import { HISTORY } from '@/lib/labels';

export function LaterNoteForm({ id }: { id: string }) {
  const [state, run] = useActionState(writeLaterNote, {});
  return (
    <form action={run} className="grid gap-4 pt-3" noValidate>
      <input type="hidden" name="id" value={id} />
      <TextArea name="body" label="Note" rows={3} state={state} />
      <Field name="reason" label="Why now?" placeholder="Test result arrived" state={state} autoComplete="off" />
      <FormMessage state={state} />
      <Submit className="btn btn-plain justify-self-start">Add note</Submit>
    </form>
  );
}

export function HistoryForm({ patientId }: { patientId: string }) {
  const [state, run] = useActionState(writeHistory, {});
  return (
    <form action={run} className="grid gap-4 pt-3" noValidate>
      <input type="hidden" name="patientId" value={patientId} />
      <Select name="category" label="Kind" empty="Choose" options={Object.entries(HISTORY).map(([value, label]) => ({ value, label }))} state={state} />
      <TextArea name="summary" label="Note" state={state} />
      <FormMessage state={state} />
      <Submit className="btn btn-plain justify-self-start">Add</Submit>
    </form>
  );
}
