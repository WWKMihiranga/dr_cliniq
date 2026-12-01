'use client';
import { Plus, Trash2 } from 'lucide-react';
import type { Medicine } from '@/lib/clinical-validation';

export type MedicineRow = Medicine & { key: string };
let next = 0;
export const blank = (): MedicineRow => ({
  key: `m${next++}`,
  name: null,
  strength: null,
  form: null,
  dose: null,
  route: null,
  frequency: null,
  duration: null,
  quantity: null,
  instructions: null,
});

const OFTEN = ['Once a day', 'Twice a day', '3 times a day', '4 times a day', 'At night', 'In the morning', 'When needed'];
const HOW = ['After food', 'Before food', 'With food', 'On an empty stomach'];

function Box({
  row,
  field,
  label,
  hint,
  list,
  onChange,
}: {
  row: MedicineRow;
  field: keyof Medicine;
  label: string;
  hint?: string;
  list?: string;
  onChange: (v: string) => void;
}) {
  const id = `${row.key}-${field}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      <input id={id} className="input" value={row[field] ?? ''} placeholder={hint} list={list} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function MedicineEditor({ rows, names, onChange }: { rows: MedicineRow[]; names: string[]; onChange: (rows: MedicineRow[]) => void }) {
  const set = (key: string, field: keyof Medicine, value: string) => onChange(rows.map((r) => (r.key === key ? { ...r, [field]: value || null } : r)));
  return (
    <div className="grid gap-4">
      <datalist id="medicine-names">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="medicine-often">
        {OFTEN.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <datalist id="medicine-how">
        {HOW.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {rows.map((r, i) => (
        <fieldset key={r.key} className="panel p-4 sm:p-5">
          <legend className="sr-only">Medicine {i + 1}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-end gap-2 sm:col-span-2">
              <div className="min-w-0 flex-1">
                <Box row={r} field="name" label={`Medicine ${i + 1}`} list="medicine-names" onChange={(v) => set(r.key, 'name', v)} />
              </div>
              <button
                type="button"
                aria-label={`Remove medicine ${i + 1}`}
                className="tilt grid size-11.5 flex-none cursor-pointer place-items-center rounded-lg hover:bg-base-200"
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              >
                <Trash2 className="size-5" aria-hidden />
              </button>
            </div>
            <Box row={r} field="dose" label="Dose" hint="1 tablet" onChange={(v) => set(r.key, 'dose', v)} />
            <Box row={r} field="frequency" label="How often" hint="Twice a day" list="medicine-often" onChange={(v) => set(r.key, 'frequency', v)} />
            <Box row={r} field="duration" label="For how long" hint="5 days" onChange={(v) => set(r.key, 'duration', v)} />
            <Box row={r} field="instructions" label="How to take it" hint="After food" list="medicine-how" onChange={(v) => set(r.key, 'instructions', v)} />
          </div>
          <details className="mt-2" open={Boolean(r.strength || r.form || r.route || r.quantity) || undefined}>
            <summary className="min-h-11 cursor-pointer content-center font-semibold">Strength, form, route, amount</summary>
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              <Box row={r} field="strength" label="Strength" hint="500 mg" onChange={(v) => set(r.key, 'strength', v)} />
              <Box row={r} field="form" label="Form" hint="Tablet" onChange={(v) => set(r.key, 'form', v)} />
              <Box row={r} field="route" label="Route" hint="By mouth" onChange={(v) => set(r.key, 'route', v)} />
              <Box row={r} field="quantity" label="Amount to give" hint="10" onChange={(v) => set(r.key, 'quantity', v)} />
            </div>
          </details>
        </fieldset>
      ))}
      <button type="button" className="btn btn-plain justify-self-start" onClick={() => onChange([...rows, blank()])}>
        <Plus className="size-4" aria-hidden /> Add medicine
      </button>
    </div>
  );
}
