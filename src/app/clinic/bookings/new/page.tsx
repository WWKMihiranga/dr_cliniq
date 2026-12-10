import { randomUUID } from 'node:crypto';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BookForm } from '@/components/clinic/booking-forms';
import { PatientForm } from '@/components/clinic/patient-form';
import { SessionPicker } from '@/components/clinic/session-picker';
import { Filters, SearchInput } from '@/components/ui/filters';
import { Empty, link, one, PageHead } from '@/components/ui/page';
import { SidePanel } from '@/components/ui/side-panel';
import { showPhone } from '@/lib/phone';
import { ageText, isDate, showDay, showRange, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { catalog, listDoctors } from '@/server/clinic/doctors';
import { getPatient, searchPatients } from '@/server/clinic/patients';
import { bookableSessions, getSession } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'New booking' };
const PATH = '/clinic/bookings/new';
const PARTS = ['booking-patient', 'booking-time', 'booking-details'];

/** One heading per part, with a quiet number before it. No badges or icon tiles. */
function Part({ n, title, action, children }: { n: number; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-section" aria-labelledby={`part-${n}`} data-tour={PARTS[n - 1]}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id={`part-${n}`}>
          <span className="num me-2 font-normal text-mute">{n}.</span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The chosen patient or time, with a way to choose again. */
function Chosen({ title, lines, change }: { title: string; lines: React.ReactNode; change: string }) {
  return (
    <div className="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-3.5">
      <div className="min-w-0">
        <p className="font-semibold break-words">{title}</p>
        <p className="text-mute">{lines}</p>
      </div>
      <Link href={change} scroll={false} className="btn btn-plain">
        Change
      </Link>
    </div>
  );
}

/** Patient, time and details on one page. Each choice is kept in the address, so Back and a reload keep it. */
export default async function Page({ searchParams }: PageProps<'/clinic/bookings/new'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const query = await searchParams;
  const q = one(query.q);
  const asked = one(query.from);
  const from = isDate(asked) && asked > today() ? asked : today();
  const until = one(query.to);
  const to = isDate(until) && until >= from ? until : undefined;
  const doctorId = uuid.safeParse(one(query.doctor)).data;
  const patientId = uuid.safeParse(one(query.patient)).data;
  const sessionId = uuid.safeParse(one(query.session)).data;
  const [found, chosenSession] = await Promise.all([patientId ? getPatient(user, patientId) : null, sessionId ? getSession(user, sessionId) : undefined]);
  const patient = found?.status === 'ACTIVE' ? found : null;
  const session = chosenSession && chosenSession.status !== 'CANCELLED' && chosenSession.status !== 'CLOSED' ? chosenSession : undefined;
  // What to keep when one part changes, so the other choices stay.
  const keep = { patient: patient?.id, session: session?.id, doctor: doctorId, from: asked === from ? from : undefined, to };
  const [people, rows, doctors, relationships] = await Promise.all([
    patient ? null : searchPatients(user, { q, limit: 8 }),
    session ? [] : bookableSessions(user, { doctorId, from, to }),
    session ? [] : listDoctors(user, { active: true }),
    patient ? [] : catalog('relationship'),
  ]);
  const phone = patient?.contacts[0] ? showPhone(patient.contacts[0].normalized_value) : '';

  return (
    <div>
      <PageHead title="New booking" back={{ href: '/clinic/bookings', label: 'Bookings' }} />

      <Part
        n={1}
        title="Patient"
        action={
          patient ? null : (
            <SidePanel
              title="New patient"
              trigger={
                <>
                  <Plus className="size-4" aria-hidden /> New patient
                </>
              }
            >
              <PatientForm
                formKey={randomUUID()}
                book
                session={session?.id}
                relationships={relationships}
                initial={q ? { [/^[\d+\s()-]+$/.test(q) ? 'phone' : 'fullName']: q } : undefined}
              />
            </SidePanel>
          )
        }
      >
        {patient ? (
          <Chosen
            title={patient.full_name}
            lines={[patient.patient_number, ageText(patient), phone || 'No phone'].filter(Boolean).join(', ')}
            change={link(PATH, { ...keep, patient: undefined })}
          />
        ) : (
          <>
            <Filters action={PATH} hidden={{ ...keep, patient: undefined }}>
              <SearchInput label="Name, phone or patient number" value={q} />
            </Filters>
            {people?.items.length ? (
              <ul className="panel rows" aria-label={q ? 'Found' : 'Newest patients'}>
                {people.items.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={link(PATH, { ...keep, patient: p.id })}
                      scroll={false}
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
            ) : (
              <Empty>{q ? 'Nobody matches that.' : 'No patients yet.'}</Empty>
            )}
          </>
        )}
      </Part>

      <Part n={2} title="Time">
        {session ? (
          <Chosen
            title={`${session.local_date === today() ? 'Today, ' : ''}${showDay(session.local_date)}`}
            lines={`${showRange(session.start_at, session.end_at)}, ${session.display_name}`}
            change={link(PATH, { ...keep, session: undefined })}
          />
        ) : (
          <SessionPicker
            rows={rows}
            doctors={doctors}
            action={PATH}
            hidden={{ patient: patient?.id, q }}
            doctorId={doctorId}
            from={from}
            to={to}
            hrefFor={(id) => link(PATH, { ...keep, session: id })}
          />
        )}
      </Part>

      <Part n={3} title="Details">
        {patient && session ? (
          <BookForm
            patientId={patient.id}
            sessionId={session.id}
            formKey={randomUUID()}
            summary={{
              patient: patient.full_name,
              phone,
              day: showDay(session.local_date),
              time: showRange(session.start_at, session.end_at),
              doctor: session.display_name,
            }}
          />
        ) : (
          <p className="text-mute">{patient ? 'Choose a time above.' : session ? 'Choose the patient above.' : 'Choose the patient and a time above.'}</p>
        )}
      </Part>
    </div>
  );
}
