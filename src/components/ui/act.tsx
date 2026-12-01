'use client';
import { useActionState } from 'react';
import type { ActionState } from '@/lib/action-state';
import { Submit } from './form';

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** One button that does one thing, with its problem shown beside it. */
export function Act({
  action,
  hidden,
  children,
  className = 'btn btn-plain',
  label,
}: {
  action: Action;
  hidden: Record<string, string>;
  children: React.ReactNode;
  className?: string;
  label?: string;
}) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-2">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Submit className={className}>
        {children}
        {label ? <span className="sr-only"> {label}</span> : null}
      </Submit>
      {state.message ? (
        <p role="alert" className="text-sm font-semibold text-error">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
