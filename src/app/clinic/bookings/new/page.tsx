import { randomUUID } from 'node:crypto';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BookForm } from '@/components/clinic/booking-forms';
import { SessionPicker } from '@/components/clinic/session-picker';
import { Filters, SearchInput } from '@/components/ui/filters';
import { Empty, link, one, PageHead } from '@/components/ui/page';
import { showPhone } from '@/lib/phone';
import { ageText, isDate, showDay, showRange, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listDoctors } from '@/server/clinic/doctors';
import { getPatient, searchPatients } from '@/server/clinic/patients';
import { bookableSessions, getSession } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'New booking' };
const PATH = '/clinic/bookings/new';

/** One question at a time: who, when, confirm. Every step has its own address, so Back always works. */
export default async function Page({ searchParams }: PageProps<'/clinic/bookings/new'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const query = await searchParams;
  const patientId = uuid.safeParse(one(query.patient)).data;
  const sessionId = uuid.safeParse(one(query.session)).data;
  const patient = patientId ? await getPatient(user, patientId) : null;
  const session = sessionId ? await getSession(user, sessionId) : undefined;

  if (patient?.status !== 'ACTIVE') {
    const q = one(query.q);
    const { items } = await searchPatients(user, { q, limit: 8 });
    return (
      <>
        <PageHead title="Who is it for?" back={{ href: '/clinic/bookings', label: 'Bookings' }} />
        <Filters action={PATH} hidden={{ session: session?.id }}>
          <SearchInput label="Name, phone or patient number" value={q} />
        </Filters>
        {items.length ? (
          <>
            <h2 className="mb-3">{q ? 'Found' : 'Newest patients'}</h2>
            <ul className="panel rows">
              {items.map((p) => (
                <li key={p.id}>
                  <Link
                    href={link(PATH, { patient: p.id, session: session?.id })}
                    className="grid gap-x-4 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[minmax(0,1fr)_9rem] sm:items-center"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold">{p.full_name}</span>
                      <span className="text-sm text-mute">{[p.patient_number, ageText(p)].filter(Boolean).join(', ')}</span>
                    </span>
                    <span className="num text-mute">{p.phone ? showPhone(p.phone) : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Empty>{q ? 'Nobody matches that.' : 'No patients yet.'}</Empty>
        )}
        <Link href={link('/clinic/patients/new', { after: 'book', q })} className="btn btn-plain mt-5">
          <Plus className="size-4" aria-hidden /> New patient
        </Link>
      </>
    );
  }

  if (!session) {
    const asked = one(query.from);
    const from = isDate(asked) && asked > today() ? asked : today();
    const doctorId = uuid.safeParse(one(query.doctor)).data;
    const [rows, doctors] = await Promise.all([bookableSessions(user, { doctorId, from }), listDoctors(user, { active: true })]);
    return (
      <>
        <PageHead title="When?" sub={`For ${patient.full_name}`} back={{ href: PATH, label: 'Change patient' }} />
        <SessionPicker
          rows={rows}
          doctors={doctors}
          action={PATH}
          hidden={{ patient: patient.id }}
          doctorId={doctorId}
          from={from}
          hrefFor={(id) => link(PATH, { patient: patient.id, session: id })}
        />
      </>
    );
  }

  return (
    <div className="max-w-2xl">
      <PageHead title="Book this?" back={{ href: link(PATH, { patient: patient.id }), label: 'Change time' }} />
      <dl className="panel rows">
        <div className="px-5 py-4">
          <dt className="text-sm text-mute">Patient</dt>
          <dd className="text-lg font-semibold">{patient.full_name}</dd>
          <dd className="num text-mute">{patient.contacts[0] ? showPhone(patient.contacts[0].normalized_value) : 'No phone'}</dd>
        </div>
        <div className="px-5 py-4">
          <dt className="text-sm text-mute">When</dt>
          <dd className="text-lg font-semibold">{showDay(session.local_date)}</dd>
          <dd className="text-mute">
            {showRange(session.start_at, session.end_at)}, {session.display_name}
          </dd>
        </div>
      </dl>
      <BookForm patientId={patient.id} sessionId={session.id} formKey={randomUUID()} />
    </div>
  );
}
