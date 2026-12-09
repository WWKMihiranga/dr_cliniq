'use client';
import { Check, Copy } from 'lucide-react';
import { useActionState, useState } from 'react';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import type { ActionState } from '@/lib/action-state';

export function InviteForm({ action }: { action: (prev: ActionState, form: FormData) => Promise<ActionState> }) {
  const [state, run] = useActionState(action, {});
  const [copied, setCopied] = useState('');
  return (
    <section className="panel p-pad">
      <h2>Invite someone</h2>
      <form action={run} className="mt-4 grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="email" label="Their email" type="email" inputMode="email" state={state.ok ? undefined : state} />
          <fieldset>
            <legend className="mb-1.5 font-semibold">Their job</legend>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['RECEPTIONIST', 'Receptionist'],
                ['CASHIER', 'Cashier'],
              ].map(([value, label], i) => (
                <label
                  key={value}
                  className="flex min-h-[2.875rem] cursor-pointer items-center justify-center rounded-lg border border-edge px-3 has-checked:border-2 has-checked:border-base-content has-checked:font-bold has-focus-visible:outline-3 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    name="role"
                    value={value}
                    defaultChecked={state.values?.role ? state.values.role === value : i === 0}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {state.link ? (
          <div role="status" className="grid gap-2 border-s-4 border-success ps-4">
            <p>Send this link to {state.message}. It works once, for 48 hours.</p>
            <code data-testid="invite-link" className="text-sm break-all">
              {state.link}
            </code>
            <button
              type="button"
              className="btn btn-plain justify-self-start"
              onClick={async () => {
                await navigator.clipboard.writeText(state.link ?? '').then(
                  () => setCopied(state.link ?? ''),
                  () => {},
                );
              }}
            >
              {copied === state.link ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied === state.link ? 'Copied' : 'Copy link'}
            </button>
          </div>
        ) : (
          <FormMessage state={state} />
        )}
        <Submit className="btn btn-primary sm:justify-self-start" pending="Creating link">
          Create invite link
        </Submit>
      </form>
    </section>
  );
}
