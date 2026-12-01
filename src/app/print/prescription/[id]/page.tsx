import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/print-button';
import { SEX } from '@/lib/labels';
import { ageText, showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { ownDoctor } from '@/server/clinic/access';
import { readPrescription } from '@/server/clinical/visits';

export const metadata: Metadata = { title: 'Prescription', robots: { index: false } };

export default async function Page({ params }: PageProps<'/print/prescription/[id]'>) {
  const user = await requireClinic('DOCTOR', 'MANAGER', 'CASHIER');
  const id = uuid.safeParse((await params).id);
  const rx = id.success ? await readPrescription(user, await ownDoctor(user), id.data) : null;
  if (!rx) notFound();
  const mark = rx.status === 'SIGNED' ? null : rx.status === 'DRAFT' ? 'DRAFT' : 'NOT VALID';
  return (
    <main data-theme="light" className="sheet-a4 mx-auto min-h-dvh max-w-3xl bg-white px-5 py-8 text-black sm:px-10">
      <PrintButton />
      <header className="border-b-2 border-black pb-4">
        <h1 className="text-2xl">{rx.clinic.name}</h1>
        <p className="whitespace-pre-line">{[rx.clinic.address, rx.clinic.contact].filter(Boolean).join('\n')}</p>
      </header>
      {mark ? <p className="mt-4 border-4 border-black p-2 text-center text-3xl font-bold tracking-widest">{mark}</p> : null}
      <dl className="mt-5 grid gap-x-8 gap-y-1 sm:grid-cols-2">
        <div>
          <dt className="sr-only">Patient</dt>
          <dd className="text-lg font-bold">{rx.full_name}</dd>
          <dd>{[rx.patient_number, ageText(rx), rx.sex && rx.sex !== 'UNKNOWN' ? SEX[rx.sex] : null].filter(Boolean).join(', ')}</dd>
        </div>
        <div className="sm:text-end">
          <dt className="sr-only">Date</dt>
          <dd>{showStamp(rx.signed_at ?? rx.created_at)}</dd>
        </div>
      </dl>
      <table className="mt-6 w-full border-collapse text-start">
        <thead>
          <tr className="border-b border-black text-start">
            <th className="py-2 pe-3 text-start font-semibold">Medicine</th>
            <th className="py-2 pe-3 text-start font-semibold">Dose</th>
            <th className="py-2 text-start font-semibold">How to take it</th>
          </tr>
        </thead>
        <tbody>
          {rx.items.map((i) => (
            <tr key={i.id} className="border-b border-neutral-400 align-top">
              <td className="py-2 pe-3">
                <span className="font-bold">{i.medicine_name}</span>
                <span className="block">{[i.strength, i.dosage_form, i.quantity ? `Give ${i.quantity}` : null].filter(Boolean).join(', ')}</span>
              </td>
              <td className="py-2 pe-3">{i.dose}</td>
              <td className="py-2">{[i.frequency, i.duration, i.route, i.instructions].filter(Boolean).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rx.clinical_instructions ? <p className="mt-5 whitespace-pre-line">{rx.clinical_instructions}</p> : null}
      <footer className="mt-14 flex justify-end">
        <div className="min-w-56 border-t border-black pt-2">
          <p className="font-bold">{rx.display_name}</p>
          <p>{[rx.qualification_name, rx.specialization_name].filter(Boolean).join(', ')}</p>
          {rx.council_number ? <p>SLMC Reg. No. {rx.council_number}</p> : null}
        </div>
      </footer>
    </main>
  );
}
