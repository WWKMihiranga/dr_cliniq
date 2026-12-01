'use client';
import { useActionState } from 'react';
import { saveSmsGateway, testSmsGateway } from '@/app/admin/actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Choices, Select } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';

export function GatewayForm({ initial, keyEnd }: { initial: Record<string, string>; keyEnd: string | null }) {
  const [state, run] = useActionState(saveSmsGateway, { values: initial } as ActionState);
  const [test, check] = useActionState(testSmsGateway, {} as ActionState);
  return (
    <div className="grid max-w-2xl gap-5">
      <form action={run} className="panel grid gap-5 p-5 sm:p-6" noValidate autoComplete="off">
        <Choices
          name="mode"
          label="SMS is"
          columns="grid-cols-3"
          options={[
            { value: 'OFF', label: 'Off' },
            { value: 'PRACTICE', label: 'Practice' },
            { value: 'LIVE', label: 'Live' },
          ]}
          state={state}
        />
        <p className="-mt-2 text-sm text-mute">Practice makes messages but sends nothing. Live sends real messages and costs money.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            name="provider"
            label="SMS company"
            options={[
              { value: 'SMSLENZ', label: 'SMSLenz' },
              { value: 'TEXTLK', label: 'Text.lk' },
            ]}
            state={state}
          />
          <Field name="baseUrl" label="Web address" type="url" state={state} />
          <Field name="userId" label="User ID (SMSLenz)" state={state} />
          <Field name="senderId" label="Sender name" maxLength={11} hint="The approved name patients see." state={state} />
          <Field
            name="apiKey"
            label="API key"
            type="password"
            autoComplete="off"
            hint={keyEnd ? `Saved, ending in ${keyEnd}. Leave empty to keep it.` : 'Not saved yet.'}
            state={state}
          />
          <Field name="unitCost" label="Cost of one SMS (LKR)" type="number" inputMode="decimal" step="0.01" min={0} state={state} />
          <Field name="timeout" label="Wait for an answer (seconds)" type="number" inputMode="numeric" min={1} max={50} state={state} />
        </div>
        <FormMessage state={state} />
        <Submit className="btn btn-primary sm:justify-self-start">Save</Submit>
      </form>
      {keyEnd ? (
        <form action={check} className="grid justify-items-start gap-3">
          <FormMessage state={test} />
          <Submit className="btn btn-plain" pending="Checking">
            Check the account
          </Submit>
        </form>
      ) : null}
    </div>
  );
}
