'use client';
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import type { ActionState } from '@/lib/action-state';

export function Submit({
  children,
  pending: label = 'Please wait',
  className = 'btn btn-primary w-full',
}: {
  children: React.ReactNode;
  pending?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? (
        <>
          <span className="loading loading-spinner loading-sm" aria-hidden />
          {label}
        </>
      ) : (
        children
      )}
    </button>
  );
}

type FieldProps = Omit<React.ComponentProps<'input'>, 'name'> & {
  name: string;
  label: string;
  hint?: string;
  state?: ActionState;
  country?: string;
  /** A small link on the label's line, such as "Forgot your password?". */
  aside?: React.ReactNode;
};

/** A number saved as 077 123 4567 or +94771234567 is shown after the +94 as 77 123 4567. */
const local = (value: string | undefined) => value?.replace(/^(?:\+94\s?|0)/, '');

export function Field({ name, label, hint, state, type = 'text', id = name, country, aside, ...rest }: FieldProps) {
  const [shown, setShown] = useState(false);
  const error = state?.errors?.[name];
  const secret = type === 'password';
  const describedBy = [hint && !error && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      {aside ? (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <label id={`${id}-label`} htmlFor={id} className="font-semibold">
            {label}
          </label>
          {aside}
        </div>
      ) : (
        <label id={`${id}-label`} htmlFor={id} className="mb-1.5 block font-semibold">
          {label}
        </label>
      )}
      <div className="relative">
        {country ? (
          // The country code is part of the label for a screen reader, and stays put while the number is typed.
          <span
            id={`${id}-country`}
            className="num pointer-events-none absolute inset-y-0 start-0 flex items-center border-e border-base-300 ps-3.5 pe-3 text-mute"
          >
            {country}
          </span>
        ) : null}
        <input
          id={id}
          name={name}
          type={secret && shown ? 'text' : type}
          defaultValue={secret ? undefined : country ? local(state?.values?.[name]) : state?.values?.[name]}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          aria-labelledby={country ? `${id}-label ${id}-country` : undefined}
          className={`input ${secret ? 'pe-12' : ''} ${country ? 'num ps-[4.75rem]' : ''}`}
          {...rest}
        />
        {secret ? (
          <button
            type="button"
            onClick={() => setShown(!shown)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 end-0 grid w-11 cursor-pointer place-items-center text-mute"
          >
            {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
          </button>
        ) : null}
      </div>
      {hint && !error ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Also brings the first problem into view, which matters on a phone with a long form. */
export function FormMessage({ state }: { state: ActionState }) {
  const spot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = spot.current?.closest('form');
    if (state.errors) form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    else if (state.matches || state.message) form?.querySelector('[role="alert"], [role="status"]')?.scrollIntoView({ block: 'nearest' });
  }, [state]);
  return (
    <>
      <span ref={spot} hidden />
      {state.message ? (
        <p role={state.ok ? 'status' : 'alert'} className={`border-s-4 ps-3 ${state.ok ? 'border-success' : 'border-error'}`}>
          {state.message}
        </p>
      ) : null}
    </>
  );
}
