import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelPrescription, startPrescription } from '@/app/clinic/clinical-actions';
import { AllergyBox } from '@/components/clinical/allergy-box';
import { NotesForm } from '@/components/clinical/notes-form';
import { ReadingsForm } from '@/components/clinical/readings';
import { RxForm } from '@/components/clinical/rx-form';
import { LaterNotes, Medicines, NotesText, PastVisits, readingText } from '@/components/clinical/show';
import { LaterNoteForm } from '@/components/clinical/small-forms';
import { Act } from '@/components/ui/act';
import { Confirm } from '@/components/ui/confirm';
import { Notice, one, PAPERS, PageHead } from '@/components/ui/page';
import type { Medicine } from '@/lib/clinical-validation';
import { HISTORY, SEX } from '@/lib/labels';
import { ageText, showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireDoctor } from '@/server/clinic/access';
import { getPatient } from '@/server/clinic/patients';
import { allergies, longTermNotes } from '@/server/clinical/background';
import { medicineNames, patientVisits, readVisit, type Visit } from '@/server/clinical/visits';

export const metadata: Metadata = { title: 'Visit' };

const toMedicine = (i: NonNullable<Visit['draftRx']>['items'][number]): Medicine => ({
  name: i.medicine_name || null,
  strength: i.strength,
  form: i.dosage_form,
  dose: i.dose || null,
  route: i.route,
  frequency: i.frequency || null,
  duration: i.duration,
  quantity: i.quantity,
  instructions: i.instructions,
});

export default async function Page({ params, searchParams }: PageProps<'/clinic/visits/[id]'>) {
  const { user, doctor } = await requireDoctor();
  const id = uuid.safeParse((await params).id);
  const v = id.success ? await readVisit(user, doctor, id.data) : null;
  const p = v ? await getPatient(user, v.patient_id) : null;
  if (!v || !p) notFound();
  const [allergy, past, notes, names] = await Promise.all([
    allergies(user, p.id),
    patientVisits(user, p.id, 20),
    longTermNotes(user, p.id),
    medicineNames(user, doctor),
  ]);
  const draft = v.status === 'DRAFT';
  const earlier = past.filter((x) => x.id !== v.id);
  const readings = v.readings.length ? (
    <ul className="mb-4 grid gap-1">
      {v.readings.map((r) => (
        <li key={r.id} className="num">
          {readingText(r)} <span className="text-sm text-mute">{showStamp(r.recorded_at)}</span>
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <>
      {!draft && one((await searchParams).signed) === '1' ? <Notice>Signed. You can call the next patient.</Notice> : null}
      {draft && doctor.credential_review_status !== 'VERIFIED' ? <Notice warn>{PAPERS}</Notice> : null}
      <PageHead
        title={p.full_name}
        sub={[
          ageText(p),
          p.sex && p.sex !== 'UNKNOWN' ? SEX[p.sex] : null,
          p.patient_number,
          v.queue ? `number ${String(v.queue.queue_number).padStart(3, '0')}` : null,
        ]
          .filter(Boolean)
          .join(', ')}
        back={{ href: `/clinic/sessions/${v.session_id}/queue`, label: 'Queue' }}
      >
        {draft ? null : (
          <Link href={`/clinic/sessions/${v.session_id}/queue`} className="btn btn-primary">
            Back to queue
          </Link>
        )}
      </PageHead>
      {allergy ? <AllergyBox patientId={p.id} data={allergy} canEdit /> : null}
      {earlier.length || notes.length ? (
        <details className="mb-6">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Before today ({earlier.length})</summary>
          <div className="grid gap-4 pt-2">
            {notes.length ? (
              <ul className="panel rows">
                {notes.map((n) => (
                  <li key={n.id} className="px-5 py-3">
                    <span className="font-semibold">{HISTORY[n.category]}</span> <span className="whitespace-pre-line">{n.summary}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {earlier.length ? <PastVisits visits={earlier} /> : null}
          </div>
        </details>
      ) : null}

      {draft ? (
        <>
          <details className="mb-6" data-tour="readings">
            <summary className="min-h-11 cursor-pointer content-center font-semibold">
              Readings {v.readings[0] ? <span className="num ms-2 font-normal">{readingText(v.readings[0])}</span> : null}
            </summary>
            <div className="panel mt-2 p-pad">
              {readings}
              <ReadingsForm id={v.id} />
            </div>
          </details>
          <NotesForm
            id={v.id}
            version={v.version}
            notes={{
              complaint: v.chief_complaint,
              history: v.history_present_illness,
              examination: v.examination_findings,
              assessment: v.assessment,
              plan: v.treatment_plan,
              followUp: v.follow_up_instructions,
              advice: v.draftRx?.clinical_instructions ?? null,
            }}
            medicines={v.draftRx?.items.map(toMedicine) ?? []}
            names={names}
          />
        </>
      ) : (
        <div className="grid gap-9">
          <section className="panel p-pad">
            <h2 className="mb-4">Notes</h2>
            <NotesText e={v} />
            {readings ? <div className="mt-4">{readings}</div> : null}
            <p className="mt-4 text-sm text-mute">Signed {v.signed_at ? showStamp(v.signed_at) : ''}</p>
            <LaterNotes rows={v.later} />
            <details className="mt-4">
              <summary className="min-h-11 cursor-pointer content-center font-semibold">Add a later note</summary>
              <LaterNoteForm key={v.later.length} id={v.id} />
            </details>
          </section>
          {v.signedRx ? (
            <section className="panel p-pad">
              <h2 className="mb-4">Prescription</h2>
              <Medicines items={v.signedRx.items} advice={v.signedRx.clinical_instructions} />
              <div className="actions mt-5">
                <a href={`/print/prescription/${v.signedRx.id}`} target="_blank" rel="noopener" className="btn btn-plain">
                  Print
                </a>
                {v.draftRx ? null : (
                  <Act action={startPrescription} hidden={{ id: v.id }}>
                    Change
                  </Act>
                )}
                <Confirm
                  trigger="Cancel prescription"
                  title="Cancel this prescription?"
                  body="It can no longer be used. Tell the patient and the cashier."
                  reason="Why?"
                  confirm="Cancel prescription"
                  danger
                  hidden={{ id: v.signedRx.id }}
                  action={cancelPrescription}
                />
              </div>
            </section>
          ) : null}
          {v.draftRx ? (
            <RxForm
              key={v.draftRx.id}
              id={v.draftRx.id}
              version={v.draftRx.version}
              medicines={v.draftRx.items.map(toMedicine)}
              advice={v.draftRx.clinical_instructions}
              names={names}
              replacing={Boolean(v.signedRx)}
            />
          ) : null}
          {!v.signedRx && !v.draftRx ? (
            <div>
              <Act action={startPrescription} hidden={{ id: v.id }}>
                Add a prescription
              </Act>
            </div>
          ) : null}
          {v.oldRx.length ? (
            <details>
              <summary className="min-h-11 cursor-pointer content-center font-semibold">Earlier prescriptions ({v.oldRx.length})</summary>
              <ul className="panel rows mt-2">
                {v.oldRx.map((r) => (
                  <li key={r.id} className="p-5">
                    <p className="mb-2 text-mute">
                      {r.status === 'VOIDED' ? `Cancelled: ${r.void_reason}` : 'Replaced'}
                      {r.signed_at ? `, signed ${showStamp(r.signed_at)}` : ''}
                    </p>
                    <Medicines items={r.items} advice={r.clinical_instructions} />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      )}
    </>
  );
}
