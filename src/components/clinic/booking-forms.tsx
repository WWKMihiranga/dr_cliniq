'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { book, changeBooking } from '@/app/clinic/desk-actions';
import { FormMessage, Submit } from '@/components/ui/form';
import { Choices, TextArea } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';

type Summary = { patient: string; phone: string; day: string; time: string; doctor: string };

/** The last part of the booking page. Book asks once more, in a dialog, with everything chosen in one place. */
export function BookForm({ patientId, sessionId, formKey, summary }: { patientId: string; sessionId: string; formKey: string; summary: Summary }) {
  const [state, run] = useActionState(book, { values: { source: 'PHONE' } } as ActionState);
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [check, setCheck] = useState<{ source: string; notes: string } | null>(null);
  // A problem from the server is shown under the form, so the dialog steps aside.
  useEffect(() => {
    if (state.errors || state.message) dialog.current?.close();
  }, [state]);
  const review = () => {
    const f = new FormData(form.current ?? undefined);
    setCheck({ source: String(f.get('source') ?? 'PHONE'), notes: String(f.get('notes') ?? '').trim() });
    dialog.current?.showModal();
  };
  return (
    <form ref={form} action={run} className="grid gap-5" noValidate>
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
      <button type="button" className="btn btn-primary sm:justify-self-start" onClick={review}>
        Review booking
      </button>
      <dialog ref={dialog} className="sheet" aria-labelledby="book-title">
        <div className="grid gap-4 p-6">
          <h2 id="book-title">Book this?</h2>
          <dl className="rows rounded-lg border border-base-300">
            {(
              [
                ['Patient', `${summary.patient}${summary.phone ? `, ${summary.phone}` : ''}`],
                ['When', `${summary.day}, ${summary.time}`],
                ['Doctor', summary.doctor],
                ['How', check?.source === 'WALK_IN' ? 'Walked in. They are marked as arrived.' : 'Phone call'],
                ['Note', check?.notes || null],
              ] as const
            ).map(([k, v]) =>
              v ? (
                <div key={k} className="grid gap-x-4 px-4 py-2.5 sm:grid-cols-[6rem_minmax(0,1fr)]">
                  <dt className="text-sm text-mute sm:text-base">{k}</dt>
                  <dd className="font-semibold break-words">{v}</dd>
                </div>
              ) : null,
            )}
          </dl>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-plain" onClick={() => dialog.current?.close()}>
              Go back
            </button>
            <Submit pending="Booking" className="btn btn-primary">
              Book now
            </Submit>
          </div>
        </div>
      </dialog>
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
