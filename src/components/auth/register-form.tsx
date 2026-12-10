'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useActionState } from 'react';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { SuccessAnimation } from '@/components/ui/success';
import type { ActionState } from '@/lib/action-state';

export function RegisterForm({ action, emailed }: { action: (prev: ActionState, form: FormData) => Promise<ActionState>; emailed: boolean }) {
  const [state, run] = useActionState(action, {});
  if (state.ok) {
    return (
      <div className="grid justify-items-start gap-4" role="status">
        <SuccessAnimation />
        <h2>We have your request</h2>
        <p className="text-mute">
          We will check the details. You can sign in once your clinic is approved, with the email and password you just chose.
          {emailed ? ' We will email you when it is ready.' : ''}
        </p>
        <div className="actions w-full">
          <Link href="/sign-in" className="btn btn-primary nudge">
            Go to sign in <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link href="/" className="btn btn-plain">
            Back to home
          </Link>
        </div>
      </div>
    );
  }
  const termsError = state.errors?.acceptTerms;
  const agreed = state.values?.acceptTerms === 'on';
  return (
    <form action={run} className="grid gap-5 sm:grid-cols-2 sm:gap-x-4" noValidate>
      <Field name="clinicName" label="Clinic name" autoComplete="organization" state={state} />
      <Field name="address" label="Clinic address" autoComplete="street-address" state={state} />
      <Field name="ownerName" label="Your full name" autoComplete="name" state={state} />
      <Field name="mobile" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" country="+94" placeholder="77 123 4567" state={state} />
      <Field name="email" label="Email you will sign in with" type="email" inputMode="email" autoComplete="username" state={state} />
      <Field
        name="password"
        label="Choose a password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters, with a capital letter, a small letter, a number and a symbol."
        state={state}
      />
      <div className="sm:col-span-2">
        <label className="flex items-start gap-3">
          {/* Kept ticked after a refused send (React empties the form), as the other answers are. */}
          <input
            key={String(agreed)}
            type="checkbox"
            name="acceptTerms"
            defaultChecked={agreed}
            className="checkbox mt-0.5"
            aria-invalid={Boolean(termsError)}
          />
          <span className="text-pretty">
            I am allowed to register this clinic, the details are correct, and I agree to the{' '}
            <Link href="/terms" target="_blank" className="textlink">
              terms
            </Link>
            . {/* Its own line from tablet up, so the sentence never breaks with a lone "I". */}
            <span className="sm:block">
              I have read the{' '}
              <Link href="/privacy" target="_blank" className="textlink">
                privacy notice
              </Link>
              .
            </span>
          </span>
        </label>
        {termsError ? <p className="mt-1.5 text-sm font-semibold text-error">{termsError}</p> : null}
      </div>
      <div className="grid gap-5 sm:col-span-2">
        <FormMessage state={state} />
        <Submit pending="Sending">Send request</Submit>
      </div>
    </form>
  );
}
