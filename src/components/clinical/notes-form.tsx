'use client';
import { TriangleAlert } from 'lucide-react';
import { unstable_rethrow } from 'next/navigation';
import { useCallback, useRef, useState, useTransition } from 'react';
import { saveNotes, signNotes } from '@/app/clinic/clinical-actions';
import type { Draft, Medicine } from '@/lib/clinical-validation';
import { SAVE_TEXT, useAutosave } from './autosave';
import { blank, MedicineEditor, type MedicineRow } from './medicine-editor';

type Notes = Omit<Draft, 'id' | 'version' | 'medicines'>;
const FIELDS = [
  ['complaint', 'What is wrong?', 2],
  ['history', 'History', 2],
  ['examination', 'What you found', 2],
  ['assessment', 'What you think it is', 2],
  ['plan', 'Plan', 2],
  ['followUp', 'Next visit', 1],
] as const;

/** Shown when a medicine may clash with a recorded allergy. The doctor must say they checked. */
export function AllergyCheck({ text, checked, onChange }: { text: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    // Only a related family (no direct match) is a softer amber warning.
    <div role="alert" className={`grid gap-3 rounded-lg border-2 p-4 ${text.startsWith('Possible cross-reaction') ? 'border-warning' : 'border-error'}`}>
      <p className="flex items-start gap-2 font-semibold">
        <TriangleAlert className="mt-0.5 size-5 flex-none" aria-hidden />
        {text}
      </p>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="checkbox mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>I have checked this, and the patient can take it.</span>
      </label>
    </div>
  );
}

export const bare = ({ key: _k, ...m }: MedicineRow): Medicine => m;

export function NotesForm({ id, version, notes, medicines, names }: { id: string; version: number; notes: Notes; medicines: Medicine[]; names: string[] }) {
  const [text, setText] = useState(notes);
  const [rows, setRows] = useState<MedicineRow[]>(() => medicines.map((m) => ({ ...blank(), ...m })));
  const [problem, setProblem] = useState('');
  const [clash, setClash] = useState('');
  const [checked, setChecked] = useState(false);
  const [signing, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const value = { ...text, medicines: rows.map(bare) };
  const save = useCallback((v: typeof value, n: number) => saveNotes({ ...v, id, version: n }), [id]);
  const auto = useAutosave(value, version, save);

  const sign = () =>
    start(async () => {
      setProblem('');
      const n = await auto.settle();
      if (n === null) {
        setProblem('Your notes are not saved yet. Check the connection and try again.');
        dialog.current?.close();
        return;
      }
      auto.release();
      let failure = '';
      let allergy = false;
      try {
        // Only comes back when something is wrong; otherwise the page moves on.
        const r = await signNotes({ ...value, id, version: n, allergyChecked: Boolean(clash) && checked });
        failure = r?.error ?? '';
        allergy = Boolean(r?.allergy);
      } catch (error) {
        unstable_rethrow(error);
        failure = 'No connection. Your notes are saved. Reload the page to see whether they were signed.';
      }
      if (!failure) return;
      auto.resume();
      // A possible allergy keeps the dialog open, so the doctor decides there and then.
      if (allergy) {
        setClash(failure);
        setChecked(false);
        return;
      }
      setProblem(failure);
      dialog.current?.close();
    });

  return (
    <div>
      <section className="panel grid gap-5 p-pad" data-tour="notes">
        <h2>Notes</h2>
        {FIELDS.map(([name, label, size]) => (
          <div key={name}>
            <label htmlFor={name} className="mb-1.5 block font-semibold">
              {label}
            </label>
            <textarea
              id={name}
              rows={size}
              className="textarea grow-text"
              value={text[name] ?? ''}
              disabled={auto.state === 'stopped'}
              onChange={(e) => setText({ ...text, [name]: e.target.value || null })}
            />
          </div>
        ))}
      </section>
      <section className="mt-section grid gap-4" data-tour="medicines">
        <h2>Medicines</h2>
        <MedicineEditor rows={rows} names={names} onChange={setRows} />
        {rows.length ? (
          <div>
            <label htmlFor="advice" className="mb-1.5 block font-semibold">
              Advice on the prescription (if any)
            </label>
            <textarea
              id="advice"
              rows={2}
              className="textarea grow-text"
              value={text.advice ?? ''}
              onChange={(e) => setText({ ...text, advice: e.target.value || null })}
            />
          </div>
        ) : null}
      </section>
      {problem || auto.error ? (
        <p role="alert" className="mt-5 border-s-4 border-error ps-3 font-semibold">
          {problem || auto.error}
        </p>
      ) : null}
      <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-gutter mt-6 flex items-center justify-between gap-4 border-t border-base-300 bg-base-200 px-gutter py-3 md:bottom-0">
        <p role="status" className="text-sm text-mute">
          {SAVE_TEXT[auto.state]}
        </p>
        <button
          type="button"
          data-tour="sign"
          className="btn btn-primary"
          disabled={signing || auto.state === 'stopped'}
          onClick={() => dialog.current?.showModal()}
        >
          Sign and finish
        </button>
      </div>
      <dialog ref={dialog} className="sheet" aria-labelledby="sign-title">
        <div className="grid gap-4 p-6">
          <h2 id="sign-title">Sign and finish?</h2>
          <p className="text-mute">After signing, the notes{rows.length ? ' and prescription' : ''} cannot be changed. You can still add a later note.</p>
          {clash ? <AllergyCheck text={clash} checked={checked} onChange={setChecked} /> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              className="btn btn-plain"
              onClick={() => {
                setClash('');
                dialog.current?.close();
              }}
            >
              Go back
            </button>
            <button type="button" className={clash ? 'btn btn-danger' : 'btn btn-primary'} disabled={signing || (Boolean(clash) && !checked)} onClick={sign}>
              {signing ? 'Signing' : clash ? 'Sign anyway' : 'Sign'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
