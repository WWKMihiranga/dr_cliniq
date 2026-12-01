import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { openPatient, shutPatient } from '@/app/clinic/desk-actions';
import { BookingList } from '@/components/clinic/booking-list';
import { MessageList } from '@/components/clinic/message-list';
import { Confirm } from '@/components/ui/confirm';
import { Empty, Facts, PageHead } from '@/components/ui/page';
import { SEX } from '@/lib/labels';
import { showPhone } from '@/lib/phone';
import { ageText, showDay, showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listBookings } from '@/server/clinic/bookings';
import { getPatient, patientHistory, relatedPatients } from '@/server/clinic/patients';
import { listMessages } from '@/server/sms/outbox';

export const metadata: Metadata = { title: 'Patient' };
const ACTION: Record<string, string> = {
  'patient.created': 'Added',
  'patient.updated': 'Details changed',
  'patient.closed': 'Record closed',
  'patient.reopened': 'Record opened again',
};

export default async function Page({ params }: PageProps<'/clinic/patients/[id]'>) {
  const user = await requireClinic();
  const id = uuid.safeParse((await params).id);
  const p = id.success ? await getPatient(user, id.data) : null;
  if (!p) notFound();
  const desk = user.role === 'MANAGER' || user.role === 'RECEPTIONIST';
  const [related, messages, bookings, history] = await Promise.all([
    relatedPatients(user, p.id),
    user.role === 'DOCTOR' ? null : listMessages(user.schema, { patientId: p.id }),
    desk ? listBookings(user, { patientId: p.id }) : null,
    desk ? patientHistory(user, p.id) : null,
  ]);
  const open = p.status === 'ACTIVE';
  return (
    <>
      <PageHead
        title={p.full_name}
        sub={[p.patient_number, ageText(p), p.sex && p.sex !== 'UNKNOWN' ? SEX[p.sex] : null].filter(Boolean).join(', ')}
        back={user.role === 'DOCTOR' ? { href: '/clinic', label: 'Home' } : { href: '/clinic/patients', label: 'Patients' }}
      >
        {desk && open ? (
          <>
            <Link href={`/clinic/patients/${p.id}/edit`} className="btn btn-plain">
              Change details
            </Link>
            <Link href={`/clinic/bookings/new?patient=${p.id}`} className="btn btn-primary">
              <Plus className="size-4" aria-hidden /> Book
            </Link>
          </>
        ) : null}
        {desk && !open ? (
          <Confirm
            trigger="Open again"
            triggerClass="btn btn-primary"
            title="Open this record again?"
            body="The patient can be booked again."
            confirm="Open"
            hidden={{ id: p.id }}
            action={openPatient}
          />
        ) : null}
      </PageHead>
      {open ? null : <p className="mb-5 border-s-4 border-accent ps-3">This record is closed: {p.deactivation_reason}</p>}
      <Facts
        items={[
          ['Called by', p.preferred_name],
          ...p.contacts.map((c): [string, React.ReactNode] => [
            c.contact_type === 'GUARDIAN_MOBILE' ? `Guardian${c.relationship ? `, ${c.relationship.toLowerCase()}` : ''}` : 'Phone',
            <a key={c.id} href={`tel:${c.normalized_value}`} className="num inline-block py-1 hover:underline">
              {showPhone(c.normalized_value)} {c.contact_person_name ? `(${c.contact_person_name})` : ''}
            </a>,
          ]),
          ['No phone because', p.contacts.length ? null : p.contact_exception_reason],
          ['Date of birth', p.date_of_birth ? showDay(p.date_of_birth) : null],
          ['Address', p.address],
        ]}
      />
      {related.length ? (
        <section className="mt-9">
          <h2 className="mb-3">Same phone</h2>
          <ul className="panel rows">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={`/clinic/patients/${r.id}`} className="flex flex-wrap justify-between gap-x-4 px-5 py-3.5 hover:bg-base-200">
                  <span className="font-semibold">{r.full_name}</span>
                  <span className="text-sm text-mute">{r.patient_number}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {bookings ? (
        <section className="mt-9">
          <h2 className="mb-3">Bookings</h2>
          {bookings.items.length ? <BookingList rows={bookings.items} show="session" /> : <Empty>No bookings yet.</Empty>}
          {bookings.total > bookings.items.length ? (
            <Link href={`/clinic/bookings?when=all&status=ALL&q=${p.patient_number}`} className="textlink mt-2 inline-block py-2">
              See all {bookings.total}
            </Link>
          ) : null}
        </section>
      ) : null}
      {messages?.items.length ? (
        <section className="mt-9">
          <h2 className="mb-3">Messages</h2>
          <MessageList rows={messages.items.slice(0, 10)} open={user.role === 'MANAGER'} />
        </section>
      ) : null}
      {history ? (
        <details className="mt-9">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Record history</summary>
          <ul className="panel rows mt-2">
            {history.map((h) => (
              <li key={h.id} className="px-5 py-3 text-sm">
                <span className="font-semibold">{ACTION[h.action] ?? h.action}</span> by {h.name ?? 'someone'}, {showStamp(h.created_at)}
                {h.reason ? <span className="block text-mute">{h.reason}</span> : null}
              </li>
            ))}
          </ul>
          {open ? (
            <div className="mt-4">
              <Confirm
                trigger="Close this record"
                title={`Close ${p.full_name}’s record?`}
                body="They cannot be booked while it is closed. Nothing is deleted."
                reason="Why?"
                confirm="Close record"
                danger
                hidden={{ id: p.id }}
                action={shutPatient}
              />
            </div>
          ) : null}
        </details>
      ) : null}
    </>
  );
}
