'use client';
import { useActionState } from 'react';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import type { ActionState } from '@/lib/action-state';

export function AddItem({ kind, action }: { kind: string; action: (prev: ActionState, form: FormData) => Promise<ActionState> }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="panel mb-6 grid gap-3 p-pad" noValidate>
      <input type="hidden" name="kind" value={kind} />
      {/* The button lines up with the box, not with a message under it. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <Field name="name" label="Add a new one" maxLength={80} state={state} />
        <Submit className="btn btn-primary mt-[1.875rem] min-h-[2.875rem] px-6" pending="Adding">
          Add
        </Submit>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
