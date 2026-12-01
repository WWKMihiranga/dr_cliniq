'use client';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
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

type FieldProps = Omit<React.ComponentProps<'input'>, 'name'> & { name: string; label: string; hint?: string; state?: ActionState };

export function Field({ name, label, hint, state, type = 'text', ...rest }: FieldProps) {
  const [shown, setShown] = useState(false);
  const error = state?.errors?.[name];
  const secret = type === 'password';
  const describedBy = [hint && !error && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          id={name}
          name={name}
          type={secret && shown ? 'text' : type}
          defaultValue={secret ? undefined : state?.values?.[name]}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={`input ${secret ? 'pe-12' : ''}`}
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
        <p id={`${name}-hint`} className="mt-1.5 text-sm text-mute">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${name}-error`} className="mt-1.5 text-sm font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p role={state.ok ? 'status' : 'alert'} className={`border-s-4 ps-3 ${state.ok ? 'border-success' : 'border-error'}`}>
      {state.message}
    </p>
  );
}
