import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Till, type TillItem } from '@/components/billing/till';
import { Filters, SearchInput } from '@/components/ui/filters';
import { Empty, one, PageHead } from '@/components/ui/page';
import { cents } from '@/lib/money';
import { showPhone } from '@/lib/phone';
import { showDay, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { readBill, unbilled, visitForTill } from '@/server/billing/bills';
import { listServices, mayDiscount, methodsOf, readSettings } from '@/server/billing/settings';
import { getPatient, searchPatients } from '@/server/clinic/patients';

export const metadata: Metadata = { title: 'New bill' };
const PATH = '/clinic/cashier/bill';

export default async function Page({ searchParams }: PageProps<'/clinic/cashier/bill'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const query = await searchParams;
  const ask = (k: string) => uuid.safeParse(one(query[k])).data;
  const draftId = ask('draft');
  const draft = draftId ? await readBill(user, draftId) : null;
  if (draftId && !draft) notFound();
  if (draft && draft.status !== 'DRAFT') redirect(`/clinic/bills/${draft.id}`);
  const bookingId = draft ? draft.appointment_id : (ask('booking') ?? null);
  const visit = bookingId ? await visitForTill(user, bookingId) : null;
  if (bookingId && !visit) notFound();
  if (visit?.bill && visit.bill.id !== draft?.id) redirect(visit.bill.status === 'DRAFT' ? `${PATH}?draft=${visit.bill.id}` : `/clinic/bills/${visit.bill.id}`);
  const patientId = draft?.patient_id ?? visit?.patient_id ?? ask('patient');
  const back = { href: '/clinic/cashier', label: 'Cashier' };

  if (!patientId) {
    const q = one(query.q);
    const found = q ? (await searchPatients(user, { q, limit: 15 })).items : [];
    return (
      <>
        <PageHead title="Who is paying?" back={back} />
        <Filters action={PATH}>
          <SearchInput label="Name, phone or patient number" value={q} />
        </Filters>
        {found.length ? (
          <ul className="panel rows">
            {found.map((p) => (
              <li key={p.id}>
                <Link href={`${PATH}?patient=${p.id}`} className="grid gap-x-4 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center">
                  <span>
                    <span className="block font-semibold">{p.full_name}</span>
                    <span className="text-sm text-mute">{p.patient_number}</span>
                  </span>
                  <span className="num text-mute">{p.phone ? showPhone(p.phone) : 'No phone'}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>{q ? 'Nobody matches that.' : 'Search for the patient.'}</Empty>
        )}
      </>
    );
  }

  const patient = await getPatient(user, patientId);
  if (!patient) notFound();
  const head = { title: patient.full_name, back };
  if (patient.status !== 'ACTIVE')
    return (
      <>
        <PageHead {...head} sub={patient.patient_number} />
        <Empty>This patient’s record is closed, so no new bill can be made.</Empty>
      </>
    );
  // A bill for a visit counts towards that doctor, so ask when there is one.
  const choices = !draft && !visit && one(query.visit) !== 'none' ? await unbilled(user, patientId) : [];
  if (choices.length)
    return (
      <>
        <PageHead {...head} sub="What is this bill for?" />
        <ul className="panel rows">
          {choices.map((c) => (
            <li key={c.id}>
              <Link href={`${PATH}?booking=${c.id}`} className="block px-5 py-3.5 hover:bg-base-200">
                <span className="block font-semibold">
                  {c.display_name}, number {c.queue_number}
                </span>
                <span className="text-mute">{c.local_date === today() ? 'Today' : showDay(c.local_date)}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link href={`${PATH}?patient=${patientId}&visit=none`} className="block px-5 py-3.5 font-semibold hover:bg-base-200">
              Something else
            </Link>
          </li>
        </ul>
      </>
    );

  const [services, settings] = await Promise.all([listServices(user, { active: true }), readSettings(user)]);
  const price = (p: string) => (cents(p) === 0n ? '' : p.replace(/\.00$/, ''));
  const start: TillItem[] = draft
    ? draft.items.map((i) => ({
        serviceId: i.service_id ?? '',
        quantity: i.quantity,
        unitPrice: i.unit_price.replace(/\.00$/, ''),
        discount: cents(i.discount) === 0n ? '' : i.discount.replace(/\.00$/, ''),
      }))
    : visit
      ? services.filter((s) => s.on_every_visit).map((s) => ({ serviceId: s.id, quantity: 1, unitPrice: price(s.price), discount: '' }))
      : [];
  return (
    <>
      <PageHead
        {...head}
        sub={
          visit
            ? `${visit.display_name}, number ${visit.queue_number}${visit.local_date === today() ? '' : `, ${showDay(visit.local_date)}`}`
            : patient.patient_number
        }
      />
      <Till
        patient={{ id: patient.id, name: patient.full_name }}
        bookingId={bookingId}
        draft={draft ? { id: draft.id, version: draft.version } : null}
        start={start}
        services={services}
        methods={methodsOf(settings)}
        mayDiscount={mayDiscount(user, settings)}
        mayReprice={user.role === 'MANAGER'}
        vat={{ taxRegistered: settings.tax_registered, vatRate: settings.vat_rate }}
        formKey={randomUUID()}
      >
        {visit?.medicines.length ? (
          <details className="panel px-5 py-2" open>
            <summary className="min-h-11 cursor-pointer content-center font-semibold">Prescription</summary>
            <ul className="grid gap-2 pb-3">
              {visit.medicines.map((m) => (
                <li key={m.id}>
                  <span className="font-semibold">{[m.medicine_name, m.strength, m.dosage_form].filter(Boolean).join(' ')}</span>
                  <span className="block text-sm text-mute">
                    {[m.dose, m.frequency, m.duration, m.quantity ? `give ${m.quantity}` : null].filter(Boolean).join(', ')}
                  </span>
                </li>
              ))}
            </ul>
            <a href={`/print/prescription/${visit.rxId}`} target="_blank" rel="noreferrer" className="textlink mb-3 inline-block py-1">
              Print prescription
            </a>
          </details>
        ) : null}
      </Till>
    </>
  );
}
