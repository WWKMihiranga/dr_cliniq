'use client';
import { TriangleAlert, X } from 'lucide-react';
import { useActionState, useEffect, useId, useRef } from 'react';
import { deleteAllergy, noAllergies, recordAllergy } from '@/app/clinic/clinical-actions';
import { Act } from '@/components/ui/act';
import { Confirm } from '@/components/ui/confirm';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Select } from '@/components/ui/inputs';
import { SEVERITY } from '@/lib/labels';
import type { Allergies } from '@/server/clinical/background';

function Add({ patientId }: { patientId: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [state, run] = useActionState(recordAllergy, {});
  useEffect(() => {
    if (state.ok) ref.current?.close();
  }, [state]);
  return (
    <>
      <button type="button" className="btn btn-plain" onClick={() => ref.current?.showModal()}>
        Add allergy
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={title}>
        <form action={run} className="grid gap-4 p-6" noValidate>
          <h2 id={title}>Add allergy</h2>
          <input type="hidden" name="patientId" value={patientId} />
          <Field name="substance" label="Allergic to" placeholder="Penicillin" state={state} autoComplete="off" />
          <Field name="reaction" label="What happens? (if known)" placeholder="Rash" state={state} autoComplete="off" />
          <Select
            name="severity"
            label="How bad? (if known)"
            empty="Choose"
            options={Object.entries(SEVERITY).map(([value, label]) => ({ value, label }))}
            state={state}
          />
          <Field name="source" label="Who said so? (if any)" placeholder="Patient" state={state} autoComplete="off" />
          <FormMessage state={state} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-plain" onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <Submit className="btn btn-primary">Add</Submit>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Always in view. "Not asked yet" is never shown as "none". */
export function AllergyBox({ patientId, data, canEdit }: { patientId: string; data: Allergies; canEdit?: boolean }) {
  const some = data.items.length > 0;
  return (
    <section
      data-tour="allergies"
      aria-label="Allergies"
      className={`panel mb-6 border-s-4 p-4 sm:p-5 ${some ? 'border-s-error' : data.status === 'UNKNOWN' ? 'border-s-accent' : 'border-s-success'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2">
            {some ? <TriangleAlert className="size-5 flex-none" aria-hidden /> : null}
            {some ? 'Allergies' : data.status === 'UNKNOWN' ? 'Allergies not asked yet' : 'No known allergies'}
          </h2>
          {some ? (
            <ul className="mt-2 grid gap-1">
              {data.items.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{a.substance}</span>
                  <span className="text-mute">
                    {[a.reaction, a.severity && a.severity !== 'UNKNOWN' ? SEVERITY[a.severity].toLowerCase() : null].filter(Boolean).join(', ')}
                  </span>
                  {canEdit ? (
                    <Confirm
                      trigger={<X className="size-4" aria-hidden />}
                      triggerLabel={`Remove ${a.substance}`}
                      triggerClass="grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-base-200"
                      title={`Remove ${a.substance}?`}
                      body="Only if it was recorded by mistake. The removal is kept in the record."
                      reason="Why?"
                      confirm="Remove"
                      danger
                      hidden={{ id: a.id }}
                      action={deleteAllergy}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {canEdit ? (
          <div className="actions">
            {data.status === 'UNKNOWN' && !some ? (
              <Act action={noAllergies} hidden={{ id: patientId }}>
                None
              </Act>
            ) : null}
            <Add patientId={patientId} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
