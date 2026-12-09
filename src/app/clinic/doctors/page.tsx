import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Filters, SearchInput } from '@/components/ui/filters';
import { Empty, one, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { Tabs } from '@/components/ui/tabs';
import { CREDENTIAL } from '@/lib/labels';
import { requireClinic } from '@/server/auth/session';
import { listDoctors } from '@/server/clinic/doctors';

export const metadata: Metadata = { title: 'Doctors' };

export default async function Page({ searchParams }: PageProps<'/clinic/doctors'>) {
  const user = await requireClinic('MANAGER');
  const query = await searchParams;
  const off = one(query.show) === 'off';
  const q = one(query.q);
  const doctors = await listDoctors(user, { active: !off, q });
  return (
    <>
      <PageHead title="Doctors">
        <Link href="/clinic/doctors/new" className="btn btn-primary">
          <Plus className="size-4" aria-hidden /> Add doctor
        </Link>
      </PageHead>
      <Tabs
        label="Doctors"
        items={[
          { href: '/clinic/doctors', text: 'Working', active: !off },
          { href: '/clinic/doctors?show=off', text: 'Turned off', active: off },
        ]}
      />
      <Filters action="/clinic/doctors" hidden={{ show: off ? 'off' : undefined }}>
        <SearchInput label="Find a doctor" value={q} />
      </Filters>
      {doctors.length ? (
        <ul className="panel rows">
          {doctors.map((d) => (
            <li key={d.id}>
              <Link
                href={`/clinic/doctors/${d.id}`}
                className="grid gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-center"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{d.display_name}</span>
                  <span className="text-sm text-mute">
                    {d.specialization_name}, {d.registration_number}
                  </span>
                </span>
                <Status tone={CREDENTIAL[d.credential_review_status][0]}>{CREDENTIAL[d.credential_review_status][1]}</Status>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{q ? 'No doctor matches that.' : off ? 'No doctor is turned off.' : 'Add your first doctor to start taking bookings.'}</Empty>
      )}
    </>
  );
}
