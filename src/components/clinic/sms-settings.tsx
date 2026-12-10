'use client';
import { useActionState } from 'react';
import { saveSmsSettings } from '@/app/clinic/queue-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import type { ActionState } from '@/lib/action-state';

const KINDS = [
  ['booking', 'A booking is made'],
  ['move', 'A booking is moved'],
  ['cancellation', 'A booking is cancelled'],
  ['turn', 'Their turn is near'],
  ['delay', 'The doctor is late'],
] as const;

export function SmsSettingsForm({ initial }: { initial: Record<string, string> }) {
  const [state, run] = useActionState(saveSmsSettings, { values: initial } as ActionState);
  const v = state.values ?? {};
  const box = (name: string, label: string) => (
    <label key={name} className="flex min-h-13 cursor-pointer items-center gap-3 px-5 py-2">
      <input key={v[name] ?? ''} type="checkbox" name={name} defaultChecked={v[name] === 'on'} className="checkbox" />
      {label}
    </label>
  );
  return (
    <form action={run} className="grid max-w-2xl gap-6" noValidate>
      <div className="panel">{box('enabled', 'Send SMS to patients')}</div>
      <fieldset data-tour="sms-when">
        <legend className="mb-3 text-[1.1875rem] font-semibold">Send when</legend>
        <div className="panel rows">{KINDS.map(([n, l]) => box(n, l))}</div>
      </fieldset>
      <div className="max-w-64">
        <Field name="threshold" label="Near means this many people before them" type="number" inputMode="numeric" min={1} max={20} state={state} />
      </div>
      <FormMessage state={state} />
      <Submit className="btn btn-primary w-full">Save</Submit>
    </form>
  );
}
