'use client';
import { useFormStatus } from 'react-dom';
import type { ActionState } from '@/lib/action-state';

type Option = { value: string; label: string };
type Base = { name: string; label: string; state?: ActionState; hint?: string };

function Wrap({ name, label, state, hint, children }: Base & { children: React.ReactNode }) {
  const error = state?.errors?.[name];
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="mt-1.5 text-sm font-semibold text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${name}-hint`} className="mt-1.5 text-sm text-mute">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
const describe = (p: Base) => (p.state?.errors?.[p.name] ? `${p.name}-error` : p.hint ? `${p.name}-hint` : undefined);

export function Select({ options, empty, ...p }: Base & { options: Option[]; empty?: string }) {
  const value = p.state?.values?.[p.name] ?? '';
  // The key keeps the choice after a failed submit, when React resets the form.
  return (
    <Wrap {...p}>
      <select
        key={value}
        id={p.name}
        name={p.name}
        defaultValue={value}
        className="select"
        aria-invalid={Boolean(p.state?.errors?.[p.name])}
        aria-describedby={describe(p)}
      >
        {empty !== undefined ? <option value="">{empty}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrap>
  );
}

export function TextArea({ rows = 2, ...p }: Base & { rows?: number }) {
  return (
    <Wrap {...p}>
      <textarea
        id={p.name}
        name={p.name}
        rows={rows}
        defaultValue={p.state?.values?.[p.name]}
        className="textarea"
        aria-invalid={Boolean(p.state?.errors?.[p.name])}
        aria-describedby={describe(p)}
      />
    </Wrap>
  );
}

/** Large tap targets for one or several choices. */
export function Choices({
  name,
  label,
  options,
  state,
  multiple,
  columns = 'grid-cols-2',
}: Base & { options: Option[]; multiple?: boolean; columns?: string }) {
  const chosen = (state?.values?.[name] ?? '').split(',');
  const error = state?.errors?.[name];
  return (
    <fieldset key={chosen.join()}>
      <legend className="mb-1.5 font-semibold">{label}</legend>
      <div className={`grid gap-2.5 ${columns}`}>
        {options.map((o) => (
          <label
            key={o.value}
            className="flex min-h-[2.875rem] cursor-pointer items-center justify-center rounded-lg border border-edge bg-base-100 px-2 text-center has-checked:border-2 has-checked:border-base-content has-checked:font-bold has-focus-visible:outline-3 has-focus-visible:outline-accent"
          >
            <input type={multiple ? 'checkbox' : 'radio'} name={name} value={o.value} defaultChecked={chosen.includes(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {error ? <p className="mt-1.5 text-sm font-semibold text-error">{error}</p> : null}
    </fieldset>
  );
}

export function Tick({ name, label, state }: Base) {
  const error = state?.errors?.[name];
  return (
    <div>
      <label className="flex items-start gap-3">
        <input type="checkbox" name={name} className="checkbox mt-0.5" aria-invalid={Boolean(error)} />
        <span>{label}</span>
      </label>
      {error ? (
        <p role="alert" className="mt-1.5 text-sm font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Busy({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <div className={pending ? 'opacity-60' : ''}>{children}</div>;
}
