'use client';
import { useActionState, useEffect, useId, useRef } from 'react';
import type { ActionState } from '@/lib/action-state';
import { FormMessage, Submit } from './form';

type Props = {
  trigger: React.ReactNode;
  triggerLabel?: string;
  triggerClass?: string;
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  reason?: string;
  hidden: Record<string, string>;
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
};

/** Native dialog: traps focus and closes on Escape without extra JavaScript. */
export function Confirm({ trigger, triggerLabel, triggerClass = 'btn btn-plain', title, body, confirm, danger, reason, hidden, action }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [state, run] = useActionState(action, {});
  useEffect(() => {
    if (state.ok) ref.current?.close();
  }, [state]);
  return (
    <>
      <button type="button" aria-label={triggerLabel} className={triggerClass} onClick={() => ref.current?.showModal()}>
        {trigger}
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={id}>
        <form action={run} className="grid gap-4 p-6">
          <h2 id={id}>{title}</h2>
          <p className="text-mute">{body}</p>
          {Object.entries(hidden).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          {reason ? (
            <label className="grid gap-1.5 font-semibold">
              {reason}
              <textarea name="reason" rows={3} required minLength={3} maxLength={300} className="textarea font-normal" />
            </label>
          ) : null}
          <FormMessage state={state} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {/* "Cancel" beside "Cancel booking" reads as the same thing, so a cancelling dialog says Go back. */}
            <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
              {/^cancel/i.test(confirm) ? 'Go back' : 'Cancel'}
            </button>
            <Submit className={danger ? 'btn btn-danger' : 'btn btn-primary'}>{confirm}</Submit>
          </div>
        </form>
      </dialog>
    </>
  );
}
