'use client';
import { useActionState } from 'react';
import { recordReadings } from '@/app/clinic/clinical-actions';
import { Field, FormMessage, Submit } from '@/components/ui/form';

export function ReadingsForm({ id }: { id: string }) {
  const [state, run] = useActionState(recordReadings, {});
  const num = { type: 'number', inputMode: 'decimal' as const, step: 'any', state };
  return (
    <form key={state.ok ? state.message : ''} action={run} className="grid gap-4" noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Field name="systolic" label="Pressure, high" {...num} />
        <Field name="diastolic" label="Pressure, low" {...num} />
        <Field name="pulse" label="Pulse" {...num} />
        <Field name="temperature" label="Temp. °C" {...num} />
        <Field name="weight" label="Weight kg" {...num} />
        <Field name="height" label="Height cm" {...num} />
        <Field name="oxygen" label="Oxygen %" {...num} />
        <Field name="breathing" label="Breaths/min" {...num} />
      </div>
      <FormMessage state={state} />
      <Submit className="btn btn-plain justify-self-start">Save readings</Submit>
    </form>
  );
}
