'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { addPatient, editPatient } from '@/app/clinic/desk-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';
import { Choices, Select, TextArea } from '@/components/ui/inputs';
import type { ActionState } from '@/lib/action-state';

type Props = { relationships: { name: string }[]; formKey?: string; book?: boolean; session?: string; initial?: Record<string, string>; editing?: boolean };

export function PatientForm({ relationships, formKey, book, session, initial, editing }: Props) {
  const [state, run] = useActionState(editing ? editPatient : addPatient, { values: initial } as ActionState);
  const v = state.values ?? {};
  const more = Boolean(
    v.preferredName ||
      v.address ||
      v.phone2 ||
      v.guardianPhone ||
      v.guardianName ||
      v.noPhoneReason ||
      ['phone2', 'guardianPhone', 'noPhoneReason'].some((k) => state.errors?.[k]),
  );
  return (
    <form action={run} className="panel grid max-w-2xl gap-5 p-pad" noValidate>
      {editing ? (
        <>
          <input type="hidden" name="id" value={initial?.id} />
          <input type="hidden" name="version" value={initial?.version} />
        </>
      ) : (
        <>
          <input type="hidden" name="key" value={formKey} />
          {book ? <input type="hidden" name="after" value="book" /> : null}
          {book && session ? <input type="hidden" name="session" value={session} /> : null}
        </>
      )}
      <Field name="fullName" label="Full name" state={state} autoComplete="off" />
      <Field name="phone" label="Phone" type="tel" inputMode="tel" country="+94" placeholder="77 123 4567" state={state} autoComplete="off" />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="dateOfBirth" label="Date of birth" type="date" state={state} />
        <Field name="age" label="Or age, if not known" type="number" inputMode="numeric" min={0} max={130} state={state} />
      </div>
      <Choices
        name="sex"
        label="Sex"
        columns="grid-cols-3"
        options={[
          { value: 'MALE', label: 'Male' },
          { value: 'FEMALE', label: 'Female' },
          { value: 'OTHER', label: 'Other' },
        ]}
        state={state}
      />
      <details key={String(more)} open={more || undefined}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold">More details, guardian, or no phone</summary>
        <div className="grid gap-5 pt-3">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field name="preferredName" label="Called by" state={state} autoComplete="off" />
            <Field name="phone2" label="Second phone" type="tel" inputMode="tel" country="+94" state={state} autoComplete="off" />
            <Field name="guardianName" label="Guardian’s name" state={state} autoComplete="off" />
            <Select
              name="guardianRelationship"
              label="Guardian is their"
              empty="Choose"
              options={relationships.map((r) => ({ value: r.name, label: r.name }))}
              state={state}
            />
            <Field name="guardianPhone" label="Guardian’s mobile" type="tel" inputMode="tel" country="+94" state={state} autoComplete="off" />
          </div>
          <TextArea name="address" label="Address" state={state} />
          <Field name="noPhoneReason" label="If there is no phone, why?" state={state} autoComplete="off" />
        </div>
      </details>
      {state.matches ? (
        <div role="alert" className="grid gap-3 border-s-4 border-accent ps-4">
          <p className="font-semibold">
            {state.matches.some((m) => m.strong) ? 'This patient may already be here' : 'This phone belongs to another patient. Is this family?'}
          </p>
          <ul className="grid gap-1">
            {state.matches.map((m) => (
              <li key={m.id}>
                <Link
                  href={book && !m.closed ? `/clinic/bookings/new?patient=${m.id}${session ? `&session=${session}` : ''}` : `/clinic/patients/${m.id}`}
                  className="textlink inline-block py-1.5"
                >
                  {m.name}
                </Link>{' '}
                <span className="num text-sm text-mute">
                  {m.number} {m.phone}
                  {m.closed ? ', closed' : ''}
                </span>
              </li>
            ))}
          </ul>
          <button type="submit" name="confirmDifferent" value="on" className="btn btn-plain justify-self-start">
            No, this is a different person
          </button>
        </div>
      ) : null}
      <FormMessage state={state} />
      <Submit className="btn btn-primary sm:justify-self-start">{editing ? 'Save changes' : book ? 'Save and book' : 'Save patient'}</Submit>
    </form>
  );
}
