'use client';
import { Check, Search, SlidersHorizontal, X } from 'lucide-react';
import Form from 'next/form';
import { useEffect, useId, useRef, useState } from 'react';

/**
 * Filters live in the address, so Back and sharing work. Choices apply at once; typing waits a moment.
 * The boxes share each row evenly, so a row always reaches the same right edge as the list under it.
 */
export function Filters({
  action,
  children,
  hidden = {},
  tour,
}: {
  action: string;
  children: React.ReactNode;
  hidden?: Record<string, string | undefined>;
  tour?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Form
      ref={form}
      action={action}
      replace
      scroll={false}
      data-tour={tour}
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
    <div className="sm:min-w-56 sm:flex-1">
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
    <label className="grid min-w-0 gap-1 text-sm text-mute sm:min-w-56 sm:flex-1">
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

/** Type part of a doctor's name and pick one. The choice applies at once; clearing it shows every doctor again. */
export function DoctorFilter({ doctors, value, name = 'doctor' }: { doctors: { id: string; display_name: string }[]; value?: string; name?: string }) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const picked = doctors.find((d) => d.id === value);
  const [text, setText] = useState(picked?.display_name ?? '');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const words = text.trim().toLowerCase();
  // While the chosen name is shown, the whole list is offered again.
  const shown = !words || words === picked?.display_name.toLowerCase() ? doctors : doctors.filter((d) => d.display_name.toLowerCase().includes(words));
  const choose = (doctor?: { id: string; display_name: string }) => {
    const form = box.current?.form;
    const hidden = form?.elements.namedItem(name) as HTMLInputElement | null;
    setText(doctor?.display_name ?? '');
    setOpen(false);
    if (hidden && hidden.value !== (doctor?.id ?? '')) {
      hidden.value = doctor?.id ?? '';
      form?.requestSubmit();
    }
  };
  return (
    <div className="filter-doctor relative sm:min-w-48 sm:flex-1">
      <input type="hidden" name={name} defaultValue={value ?? ''} />
      <input
        ref={box}
        type="text"
        role="combobox"
        aria-label="Doctor"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[at] ? `${id}-${shown[at].id}` : undefined}
        placeholder="All doctors"
        autoComplete="off"
        value={text}
        className={`input ${text ? 'pe-11' : ''}`}
        onChange={(e) => {
          // Typing only narrows the list; the filters change when a doctor is picked.
          e.stopPropagation();
          setText(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setText(picked?.display_name ?? '');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setAt((i) => (shown.length ? (i + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length : 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (open && shown[at]) choose(shown[at]);
            else if (!text.trim()) choose();
          } else if (e.key === 'Escape') {
            setOpen(false);
            setText(picked?.display_name ?? '');
          }
        }}
      />
      {text ? (
        <button
          type="button"
          aria-label="Show all doctors"
          className="absolute inset-y-0 end-0 grid w-11 cursor-pointer place-items-center text-mute hover:text-base-content"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => choose()}
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
      {open ? (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label="Doctors"
          className="pick panel absolute inset-x-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto p-1.5 shadow-lg"
        >
          {shown.length ? (
            shown.map((d, i) => (
              <div
                key={d.id}
                id={`${id}-${d.id}`}
                role="option"
                tabIndex={-1}
                aria-selected={d.id === value}
                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 ${i === at ? 'bg-base-200' : ''} ${d.id === value ? 'font-semibold' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAt(i)}
                onClick={() => choose(d)}
                onKeyDown={(e) => e.key === 'Enter' && choose(d)}
              >
                <span className="min-w-0 flex-1 truncate">{d.display_name}</span>
                {d.id === value ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
              </div>
            ))
          ) : (
            <p className="px-3 py-2.5 text-mute">No doctor by that name</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
