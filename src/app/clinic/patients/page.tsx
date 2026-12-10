import { randomUUID } from 'node:crypto';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PatientForm } from '@/components/clinic/patient-form';
import { Filters, SearchInput } from '@/components/ui/filters';
import { Empty, one, PageHead, Pager } from '@/components/ui/page';
import { SidePanel } from '@/components/ui/side-panel';
import { Tabs } from '@/components/ui/tabs';
import { SEX } from '@/lib/labels';
import { showPhone } from '@/lib/phone';
import { ageText } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { catalog } from '@/server/clinic/doctors';
import { PAGE, searchPatients } from '@/server/clinic/patients';

export const metadata: Metadata = { title: 'Patients' };
const PATH = '/clinic/patients';

export default async function Page({ searchParams }: PageProps<'/clinic/patients'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST', 'CASHIER', 'DOCTOR');
  const query = await searchParams;
  const q = one(query.q);
  const closed = one(query.show) === 'closed';
  const desk = user.role === 'MANAGER' || user.role === 'RECEPTIONIST';
  const [{ items, total, page }, relationships] = await Promise.all([
    searchPatients(user, { q, closed, page: Number(one(query.page)) || 1 }),
    desk ? catalog('relationship') : [],
  ]);
  return (
    <>
      <PageHead title="Patients">
        {desk ? (
          <SidePanel
            tour="add-patient"
            title="Add patient"
            triggerClass="btn btn-primary"
            trigger={
              <>
                <Plus className="size-4" aria-hidden /> Add patient
              </>
            }
          >
            <PatientForm formKey={randomUUID()} relationships={relationships} />
          </SidePanel>
        ) : null}
      </PageHead>
      {desk ? (
        <Tabs
          tour="patients-tabs"
          label="Patients"
          items={[
            { href: PATH, text: 'Open', active: !closed },
            { href: `${PATH}?show=closed`, text: 'Closed', active: closed },
          ]}
        />
      ) : null}
      <Filters tour="patient-search" action={PATH} hidden={{ show: closed ? 'closed' : undefined }}>
        <SearchInput label="Name, phone or patient number" value={q} />
      </Filters>
      {items.length ? (
        <ul className="panel rows" data-tour="patients-list">
          {items.map((p) => (
            <li key={p.id}>
              <Link href={`${PATH}/${p.id}`} className="grid gap-x-4 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center">
                <span className="min-w-0">
                  <span className="block font-semibold">{p.full_name}</span>
                  <span className="text-sm text-mute">
                    {[p.patient_number, ageText(p), p.sex && p.sex !== 'UNKNOWN' ? SEX[p.sex] : null].filter(Boolean).join(', ')}
                  </span>
                </span>
                <span className="num text-mute">{p.phone ? showPhone(p.phone) : 'No phone'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{q ? 'Nobody matches that. Check the spelling or try the phone number.' : closed ? 'No closed records.' : 'No patients yet.'}</Empty>
      )}
      <Pager path={PATH} query={{ q, show: closed ? 'closed' : undefined }} page={page} total={total} size={PAGE} />
    </>
  );
}
