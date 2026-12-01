'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { EnrolForm } from '@/components/auth/forms';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import type { ActionState } from '@/lib/action-state';

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function TwoStepOn({ action, setup }: { action: Action; setup: { qr: string; secret: string } | null }) {
  if (!setup) {
    return (
      <>
        <p className="mt-1 mb-4 text-mute">Off. Turn it on to ask for a code from your phone each time you sign in.</p>
        <Link href="/clinic/account?setup=1" className="btn btn-plain">
          Set up
        </Link>
      </>
    );
  }
  return (
    <div className="mt-4">
      <EnrolForm action={action} qr={setup.qr} secret={setup.secret} next="/clinic/account" />
    </div>
  );
}

export function TwoStepOff({ action }: { action: Action }) {
  const [state, run] = useActionState(action, {});
  return (
    <form action={run} className="mt-1 grid gap-4" noValidate>
      <p className="text-mute">On. To turn it off, type your password and a code.</p>
      <Field id="off-password" name="password" label="Password" type="password" autoComplete="current-password" state={state} />
      <Field id="off-code" name="code" label="Code" autoComplete="one-time-code" hint="6 digits from your app, or a recovery code." state={state} />
      <FormMessage state={state} />
      <Submit className="btn btn-plain justify-self-start">Turn off</Submit>
    </form>
  );
}
