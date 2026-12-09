import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { openPatient, shutPatient } from '@/app/clinic/desk-actions';
import { BillList } from '@/components/billing/lists';
import { BookingList } from '@/components/clinic/booking-list';
import { MessageList } from '@/components/clinic/message-list';
import { AllergyBox } from '@/components/clinical/allergy-box';
import { PastVisits } from '@/components/clinical/show';
import { HistoryForm } from '@/components/clinical/small-forms';
import { Confirm } from '@/components/ui/confirm';
import { Empty, Facts, PageHead } from '@/components/ui/page';
import { HISTORY, SEX } from '@/lib/labels';
import { showPhone } from '@/lib/phone';
import { ageText, dayOf, showDay, showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listBills } from '@/server/billing/bills';
import { listBookings } from '@/server/clinic/bookings';
import { getPatient, patientHistory, relatedPatients } from '@/server/clinic/patients';
import { allergies, longTermNotes } from '@/server/clinical/background';
import { patientVisits, visitDates } from '@/server/clinical/visits';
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
  const till = user.role === 'MANAGER' || user.role === 'CASHIER';
  const [allergy, visits, notes, dates, related, messages, bookings, history, bills] = await Promise.all([
    allergies(user, p.id),
    patientVisits(user, p.id),
    longTermNotes(user, p.id),
    user.role === 'RECEPTIONIST' ? visitDates(user, p.id) : null,
    relatedPatients(user, p.id),
    user.role === 'DOCTOR' ? null : listMessages(user.schema, { patientId: p.id }),
    desk ? listBookings(user, { patientId: p.id }) : null,
    desk ? patientHistory(user, p.id) : null,
    till ? listBills(user, { patientId: p.id }) : null,
  ]);
  const open = p.status === 'ACTIVE';
  return (
    <>
      <PageHead
        title={p.full_name}
        sub={[p.patient_number, ageText(p), p.sex && p.sex !== 'UNKNOWN' ? SEX[p.sex] : null].filter(Boolean).join(', ')}
        back={{ href: '/clinic/patients', label: 'Patients' }}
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
        {user.role === 'CASHIER' && open ? (
          <Link href={`/clinic/cashier/bill?patient=${p.id}`} className="btn btn-primary">
            <Plus className="size-4" aria-hidden /> New bill
          </Link>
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
      {open ? null : <p className="mb-6 border-s-4 border-accent ps-3">This record is closed: {p.deactivation_reason}</p>}
      {allergy ? <AllergyBox patientId={p.id} data={allergy} canEdit={user.role === 'DOCTOR'} /> : null}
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
      {user.role === 'DOCTOR' || user.role === 'MANAGER' ? (
        <>
          <section className="mt-section">
            <h2 className="mb-3">Visits</h2>
            {visits.length ? <PastVisits visits={visits} open /> : <Empty>No signed visits yet.</Empty>}
          </section>
          {notes.length || user.role === 'DOCTOR' ? (
            <section className="mt-section">
              <h2 className="mb-3">Long-term notes</h2>
              {notes.length ? (
                <ul className="panel rows">
                  {notes.map((n) => (
                    <li key={n.id} className="px-5 py-3.5">
                      <span className="font-semibold">{HISTORY[n.category]}</span>
                      <span className="block whitespace-pre-line">{n.summary}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {user.role === 'DOCTOR' ? (
                <details className="mt-2">
                  <summary className="min-h-11 cursor-pointer content-center font-semibold">Add a long-term note</summary>
                  <div className="max-w-xl">
                    <HistoryForm patientId={p.id} />
                  </div>
                </details>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
      {dates?.length ? (
        <section className="mt-section">
          <h2 className="mb-3">Past visits</h2>
          <ul className="panel rows">
            {dates.map((d) => (
              <li key={d.id} className="px-5 py-3.5">
                <span className="font-semibold">{showDay(d.local_date)}</span>, {d.display_name}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {related.length ? (
        <section className="mt-section">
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
        <section className="mt-section">
          <h2 className="mb-3">Bookings</h2>
          {bookings.items.length ? <BookingList rows={bookings.items} show="session" /> : <Empty>No bookings yet.</Empty>}
          {bookings.total > bookings.items.length ? (
            <Link href={`/clinic/bookings?when=all&status=ALL&q=${p.patient_number}`} className="textlink mt-2 inline-block py-2">
              See all {bookings.total}
            </Link>
          ) : null}
        </section>
      ) : null}
      {bills ? (
        <section className="mt-section">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2>Bills</h2>
            {desk && open ? (
              <Link href={`/clinic/cashier/bill?patient=${p.id}`} className="btn btn-plain">
                <Plus className="size-4" aria-hidden /> New bill
              </Link>
            ) : null}
          </div>
          {bills.items.length ? <BillList rows={bills.items} names={false} /> : <Empty>No bills yet.</Empty>}
          {bills.totals.n > bills.items.length ? (
            // Bills cannot be older than the record, so the list starts there instead of at the usual last 30 days.
            <Link href={`/clinic/bills?q=${p.patient_number}&from=${dayOf(p.created_at)}`} className="textlink mt-2 inline-block py-2">
              See all {bills.totals.n}
            </Link>
          ) : null}
        </section>
      ) : null}
      {messages?.items.length ? (
        <section className="mt-section">
          <h2 className="mb-3">Messages</h2>
          <MessageList rows={messages.items.slice(0, 10)} open={user.role === 'MANAGER'} />
          {messages.totals.total > 10 ? (
            user.role === 'MANAGER' ? (
              <Link href={`/clinic/messages?patient=${p.id}&from=${dayOf(p.created_at)}`} className="textlink mt-2 inline-block py-2">
                See all {messages.totals.total}
              </Link>
            ) : (
              <p className="mt-2 text-sm text-mute">The latest 10 of {messages.totals.total}.</p>
            )
          ) : null}
        </section>
      ) : null}
      {history ? (
        <details className="mt-section">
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
            <div className="actions mt-4">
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
