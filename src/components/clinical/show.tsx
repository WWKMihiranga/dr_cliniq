import { showDay, showStamp } from '@/lib/time';
import type { PastVisit, Visit } from '@/server/clinical/visits';

type Reading = Visit['readings'][number];
export function readingText(r: Reading): string {
  const n = (v: string | null) => (v === null ? null : String(Number(v)));
  return [
    r.systolic_mmhg !== null ? `${r.systolic_mmhg}/${r.diastolic_mmhg} mmHg` : null,
    r.pulse_bpm !== null ? `pulse ${r.pulse_bpm}` : null,
    r.temperature_c !== null ? `${n(r.temperature_c)} °C` : null,
    r.spo2_percent !== null ? `oxygen ${r.spo2_percent}%` : null,
    r.respiratory_rate !== null ? `${r.respiratory_rate} breaths a minute` : null,
    r.weight_kg !== null ? `${n(r.weight_kg)} kg` : null,
    r.height_cm !== null ? `${n(r.height_cm)} cm` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

type NotesOf = Pick<Visit, 'chief_complaint' | 'history_present_illness' | 'examination_findings' | 'assessment' | 'treatment_plan' | 'follow_up_instructions'>;
export function NotesText({ e }: { e: NotesOf }) {
  const rows = [
    ['What is wrong', e.chief_complaint],
    ['History', e.history_present_illness],
    ['Found', e.examination_findings],
    ['Assessment', e.assessment],
    ['Plan', e.treatment_plan],
    ['Next visit', e.follow_up_instructions],
  ].filter(([, v]) => v);
  return (
    <dl className="grid gap-3">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-x-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <dt className="text-mute">{k}</dt>
          <dd className="break-words whitespace-pre-line">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

type Item = NonNullable<Visit['signedRx']>['items'][number];
export function Medicines({ items, advice }: { items: Item[]; advice?: string | null }) {
  return (
    <>
      <ol className="grid list-decimal gap-2 ps-5">
        {items.map((i) => (
          <li key={i.id}>
            <span className="font-semibold">{[i.medicine_name, i.strength, i.dosage_form].filter(Boolean).join(' ')}</span>
            <span className="block text-mute">
              {[i.dose, i.frequency, i.duration, i.route, i.quantity ? `give ${i.quantity}` : null, i.instructions].filter(Boolean).join(', ')}
            </span>
          </li>
        ))}
      </ol>
      {advice ? <p className="mt-3 whitespace-pre-line">{advice}</p> : null}
    </>
  );
}

export function LaterNotes({ rows }: { rows: { id: string; body: string; reason: string; created_at: Date; author?: string }[] }) {
  return rows.length ? (
    <ul className="mt-4 grid gap-3">
      {rows.map((l) => (
        <li key={l.id} className="border-s-4 border-base-300 ps-3">
          <p className="break-words whitespace-pre-line">{l.body}</p>
          <p className="text-sm text-mute">
            Added {showStamp(l.created_at)}
            {l.author ? ` by ${l.author}` : ''}: {l.reason}
          </p>
        </li>
      ))}
    </ul>
  ) : null;
}

export function PastVisits({ visits, open }: { visits: PastVisit[]; open?: boolean }) {
  return (
    <ul className="panel rows">
      {visits.map((v, i) => (
        <li key={v.id}>
          <details open={(open && i === 0) || undefined}>
            <summary className="min-h-14 cursor-pointer content-center px-5 py-3">
              <span className="font-semibold">{showDay(v.local_date)}</span>, {v.display_name}
              {v.assessment || v.chief_complaint ? (
                <span className="block text-sm text-mute">{(v.assessment ?? v.chief_complaint)?.split('\n')[0]?.slice(0, 110)}</span>
              ) : null}
            </summary>
            <div className="grid gap-5 px-5 pt-1 pb-5">
              <NotesText e={v} />
              {v.reading ? <p className="num">{readingText(v.reading)}</p> : null}
              {v.rx ? (
                <div>
                  <h3 className="mb-2 font-semibold">Medicines</h3>
                  <Medicines items={v.rx.items} advice={v.rx.clinical_instructions} />
                  <a href={`/print/prescription/${v.rx.id}`} target="_blank" rel="noopener" className="textlink mt-2 inline-block py-2">
                    Print prescription
                  </a>
                </div>
              ) : null}
              <LaterNotes rows={v.later} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
