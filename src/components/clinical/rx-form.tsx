'use client';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import { discardPrescription, saveRx, signRxNow } from '@/app/clinic/clinical-actions';
import { Act } from '@/components/ui/act';
import type { Medicine } from '@/lib/clinical-validation';
import { SAVE_TEXT, useAutosave } from './autosave';
import { blank, MedicineEditor, type MedicineRow } from './medicine-editor';
import { AllergyCheck, bare } from './notes-form';

/** A prescription added or replaced after the notes were signed. */
export function RxForm({
  id,
  version,
  medicines,
  advice: first,
  names,
  replacing,
}: {
  id: string;
  version: number;
  medicines: Medicine[];
  advice: string | null;
  names: string[];
  replacing: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<MedicineRow[]>(() => (medicines.length ? medicines.map((m) => ({ ...blank(), ...m })) : [blank()]));
  const [advice, setAdvice] = useState(first);
  const [problem, setProblem] = useState('');
  const [clash, setClash] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, start] = useTransition();
  const value = { advice, medicines: rows.map(bare) };
  const save = useCallback((v: typeof value, n: number) => saveRx({ ...v, id, version: n }), [id]);
  const auto = useAutosave(value, version, save);
  const sign = () =>
    start(async () => {
      setProblem('');
      const n = await auto.settle();
      if (n === null) return setProblem('This is not saved yet. Check the connection and try again.');
      const r = await signRxNow({ ...value, id, version: n, allergyChecked: Boolean(clash) && checked }).catch((error) => {
        unstable_rethrow(error);
        return { error: 'No connection. Try again.', allergy: false };
      });
      if ('error' in r) {
        if (r.allergy) {
          setChecked(false);
          return setClash(r.error);
        }
        return setProblem(r.error);
      }
      auto.release();
      router.refresh();
    });
  return (
    <section className="grid gap-4">
      <h2>{replacing ? 'New prescription' : 'Prescription'}</h2>
      {replacing ? <p className="text-mute">The earlier one stays valid until you sign this.</p> : null}
      <MedicineEditor rows={rows} names={names} onChange={setRows} />
      <div>
        <label htmlFor="advice" className="mb-1.5 block font-semibold">
          Advice (if any)
        </label>
        <textarea id="advice" rows={2} className="textarea grow-text" value={advice ?? ''} onChange={(e) => setAdvice(e.target.value || null)} />
      </div>
      {clash ? <AllergyCheck text={clash} checked={checked} onChange={setChecked} /> : null}
      {problem || auto.error ? (
        <p role="alert" className="border-s-4 border-error ps-3 font-semibold">
          {problem || auto.error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={clash ? 'btn btn-danger' : 'btn btn-primary'} disabled={busy || (Boolean(clash) && !checked)} onClick={sign}>
          {clash ? 'Sign anyway' : 'Sign prescription'}
        </button>
        <Act action={discardPrescription} hidden={{ id }}>
          Discard
        </Act>
        <p role="status" className="text-sm text-mute">
          {SAVE_TEXT[auto.state]}
        </p>
      </div>
    </section>
  );
}
