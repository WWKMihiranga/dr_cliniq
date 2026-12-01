'use client';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import type { ActionState } from '@/lib/action-state';
import { FormMessage, Submit } from './form';

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** A short form in a dialog. A fresh key on each opening makes a double press count once. */
export function FormDialog({
  trigger,
  triggerClass = 'btn btn-plain',
  title,
  confirm,
  danger,
  hidden,
  initial,
  action,
  children,
}: {
  trigger: React.ReactNode;
  triggerClass?: string;
  title: string;
  confirm: string;
  danger?: boolean;
  hidden: Record<string, string>;
  initial?: Record<string, string>;
  action: Action;
  children: (state: ActionState) => React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [key, setKey] = useState('');
  const [state, run] = useActionState(action, { values: initial } as ActionState);
  useEffect(() => {
    if (state.ok) ref.current?.close();
  }, [state]);
  return (
    <>
      <button
        type="button"
        className={triggerClass}
        onClick={() => {
          setKey(crypto.randomUUID());
          ref.current?.showModal();
        }}
      >
        {trigger}
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={id}>
        {key ? (
          <form key={key} action={run} className="grid gap-4 p-6" noValidate>
            <h2 id={id}>{title}</h2>
            <input type="hidden" name="key" value={key} />
            {Object.entries(hidden).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            {children(state.ok ? { values: initial } : state)}
            <FormMessage state={state.ok ? {} : state} />
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
                Cancel
              </button>
              <Submit className={danger ? 'btn btn-danger' : 'btn btn-primary'}>{confirm}</Submit>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
