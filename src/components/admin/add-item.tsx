'use client';
import { useActionState } from 'react';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import type { ActionState } from '@/lib/action-state';

export function AddItem({ kind, action }: { kind: string; action: (prev: ActionState, form: FormData) => Promise<ActionState> }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="grid gap-3" noValidate>
      <input type="hidden" name="kind" value={kind} />
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,24rem)_auto] sm:justify-start">
        <Field name="name" label="Add a new one" maxLength={80} state={state} />
        <Submit className="btn btn-primary" pending="Adding">
          Add
        </Submit>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
