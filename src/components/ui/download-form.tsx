'use client';
import { Download } from 'lucide-react';
import { useActionState, useEffect, useId, useRef } from 'react';
import type { ActionState } from '@/lib/action-state';
import { Field, FormMessage, Submit } from './form';

/** Asks for the password, then starts the download. */
export function DownloadForm({
  action,
  id,
  trigger,
  label,
  triggerClass = 'btn btn-plain',
  title,
  body,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  id?: string;
  trigger: string;
  label?: string;
  triggerClass?: string;
  title: string;
  body: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const head = useId();
  const field = useId();
  const [state, run] = useActionState(action, {});
  useEffect(() => {
    if (!state.link) return;
    ref.current?.close();
    location.assign(state.link);
  }, [state]);
  return (
    <>
      <button type="button" className={triggerClass} aria-label={label} onClick={() => ref.current?.showModal()}>
        <Download className="size-4" aria-hidden /> {trigger}
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={head}>
        <form action={run} className="grid gap-4 p-6" noValidate>
          <h2 id={head}>{title}</h2>
          <p className="text-mute">{body}</p>
          {id ? <input type="hidden" name="id" value={id} /> : null}
          <Field id={field} name="password" label="Your password" type="password" autoComplete="current-password" state={state} />
          <FormMessage state={state.link ? {} : state} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <Submit className="btn btn-primary">Download</Submit>
          </div>
        </form>
      </dialog>
    </>
  );
}
