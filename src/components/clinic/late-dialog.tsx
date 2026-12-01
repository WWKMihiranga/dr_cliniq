'use client';
import { useActionState, useEffect, useId, useRef } from 'react';
import { sessionLate } from '@/app/clinic/queue-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';

export function LateDialog({ id }: { id: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [state, run] = useActionState(sessionLate, {});
  useEffect(() => {
    if (state.ok) ref.current?.close();
  }, [state]);
  return (
    <>
      <button type="button" className="btn btn-plain" onClick={() => ref.current?.showModal()}>
        Doctor is late
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={title}>
        <form action={run} className="grid gap-4 p-6" noValidate>
          <h2 id={title}>Doctor is late</h2>
          <p className="text-mute">Waiting patients see this on their page. Those with SMS on get a message.</p>
          <input type="hidden" name="id" value={id} />
          <Field name="reason" label="Why?" state={state} placeholder="Held up at the hospital" />
          <Field name="hint" label="New time (if known)" state={state} placeholder="About 10.30" />
          <FormMessage state={state} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <Submit className="btn btn-primary">Save</Submit>
          </div>
        </form>
      </dialog>
    </>
  );
}
