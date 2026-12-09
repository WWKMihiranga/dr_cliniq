'use client';
import { Search, SlidersHorizontal } from 'lucide-react';
import Form from 'next/form';
import { useEffect, useRef, useState } from 'react';

/** Filters live in the address, so Back and sharing work. Choices apply at once; typing waits a moment. */
export function Filters({ action, children, hidden = {} }: { action: string; children: React.ReactNode; hidden?: Record<string, string | undefined> }) {
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Form
      ref={form}
      action={action}
      replace
      scroll={false}
      className="filters mb-6 grid gap-3 sm:flex sm:flex-wrap sm:items-end"
      onChange={(e) => {
        clearTimeout(timer.current);
        const typing = e.target instanceof HTMLInputElement && e.target.type === 'search';
        timer.current = setTimeout(() => form.current?.requestSubmit(), typing ? 350 : 0);
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      {children}
    </Form>
  );
}

export function SearchInput({ label, value, name = 'q' }: { label: string; value?: string; name?: string }) {
  return (
    <div className="filter-search relative sm:flex-1">
      <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-mute" aria-hidden />
      <input type="search" name={name} defaultValue={value} aria-label={label} placeholder={label} autoComplete="off" className="input ps-11" maxLength={100} />
    </div>
  );
}

export function FilterSelect({
  name,
  label,
  value = '',
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="sm:max-w-60 sm:min-w-48 sm:flex-1">
      <select key={value} name={name} defaultValue={value} aria-label={label} className="select">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function FilterDate({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <label className="grid min-w-0 gap-1 text-sm text-mute sm:w-44">
      {label}
      <input key={value} type="date" name={name} defaultValue={value} className="input min-w-0" />
    </label>
  );
}

/** Two dates, side by side on a phone. */
export function FilterDays({ from, to }: { from: string; to: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:contents">
      <FilterDate name="from" label="From" value={from} />
      <FilterDate name="to" label="To" value={to} />
    </div>
  );
}

/** On phones the list comes first; the filters open from one button. */
export function MoreFilters({ active, children }: { active: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(active);
  return (
    <>
      <button type="button" aria-expanded={open} className="btn btn-plain sm:hidden" onClick={() => setOpen(!open)}>
        <SlidersHorizontal className="size-4" aria-hidden /> {open ? 'Hide filters' : 'Filter'}
      </button>
      <div className={open ? 'grid gap-3 sm:contents' : 'hidden sm:contents'}>{children}</div>
    </>
  );
}
