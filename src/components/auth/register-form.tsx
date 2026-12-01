'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { SuccessAnimation } from '@/components/ui/success';
import type { ActionState } from '@/lib/action-state';

export function RegisterForm({ action }: { action: (prev: ActionState, form: FormData) => Promise<ActionState> }) {
  const [state, run] = useActionState(action, {});
  if (state.ok) {
    return (
      <div className="grid justify-items-start gap-4" role="status">
        <SuccessAnimation />
        <h2>We have your request</h2>
        <p className="text-mute">We will check the details. Once approved, sign in with the email and password you just chose.</p>
        <Link href="/" className="btn btn-plain">
          Back to home
        </Link>
      </div>
    );
  }
  const termsError = state.errors?.acceptTerms;
  return (
    <form action={run} className="grid gap-5" noValidate>
      <Field name="clinicName" label="Clinic name" autoComplete="organization" state={state} />
      <Field name="ownerName" label="Your full name" autoComplete="name" state={state} />
      <Field name="mobile" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="077 123 4567" state={state} />
      <Field name="address" label="Clinic address" autoComplete="street-address" state={state} />
      <Field name="email" label="Email" type="email" inputMode="email" autoComplete="username" hint="You will sign in with this." state={state} />
      <Field
        name="password"
        label="Choose a password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters, with a capital letter, a small letter, a number and a symbol."
        state={state}
      />
      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="acceptTerms" className="checkbox mt-0.5" aria-invalid={Boolean(termsError)} />
          <span>
            I am allowed to register this clinic, the details are correct, and I agree to the{' '}
            <Link href="/terms" target="_blank" className="textlink">
              terms
            </Link>
            . I have read the{' '}
            <Link href="/privacy" target="_blank" className="textlink">
              privacy notice
            </Link>
            .
          </span>
        </label>
        {termsError ? <p className="mt-1.5 text-sm font-semibold text-error">{termsError}</p> : null}
      </div>
      <FormMessage state={state} />
      <Submit pending="Sending">Send request</Submit>
    </form>
  );
}
