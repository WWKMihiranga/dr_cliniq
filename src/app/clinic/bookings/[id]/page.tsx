import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { dropBooking } from '@/app/clinic/desk-actions';
import { arrived, trackingLink } from '@/app/clinic/queue-actions';
import { MessageList } from '@/components/clinic/message-list';
import { Act } from '@/components/ui/act';
import { Confirm } from '@/components/ui/confirm';
import { CopyLink } from '@/components/ui/copy-link';
import { Facts, Notice, one, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { bookingStatus, SOURCE } from '@/lib/labels';
import { showDay, showRange, showStamp, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { getBooking, queueLabel } from '@/server/clinic/bookings';
import { listMessages } from '@/server/sms/outbox';

export const metadata: Metadata = { title: 'Booking' };

export default async function Page({ params, searchParams }: PageProps<'/clinic/bookings/[id]'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const id = uuid.safeParse((await params).id);
  const b = id.success ? await getBooking(user, id.data) : null;
  if (!b) notFound();
  const live = b.status === 'CONFIRMED';
  const changeable = live && !b.checked_in_at;
  const fresh = live && one((await searchParams).new) === '1';
  const [tone, text] = bookingStatus(b);
  const { items: messages } = await listMessages(user.schema, { appointmentId: b.id });
  const canArrive = changeable && b.local_date === today() && b.session_status !== 'CLOSED';
  return (
    <>
      <PageHead title={b.full_name} sub={b.booking_reference} back={{ href: `/clinic/bookings?d=${b.local_date}`, label: 'Bookings' }}>
        {changeable ? (
          <>
            <Confirm
              trigger="Cancel booking"
              title="Cancel this booking?"
              body={`Are you sure? ${b.full_name}, ${showDay(b.local_date)}, number ${queueLabel(b.queue_number)}. The number is not given to anyone else.`}
              reason="Why?"
              confirm="Cancel booking"
              danger
              hidden={{ id: b.id }}
              action={dropBooking}
            />
            <Link href={`/clinic/bookings/${b.id}/move`} className="btn btn-plain">
              Move
            </Link>
            {canArrive ? (
              <Act action={arrived} hidden={{ id: b.id }} className="btn btn-primary">
                Arrived
              </Act>
            ) : null}
          </>
        ) : null}
      </PageHead>
      {fresh ? <Notice>Booked. Give the patient this number.</Notice> : null}
      {b.status === 'RESCHEDULED' && b.movedTo ? (
        <p className="mb-6 border-s-4 border-accent ps-3">
          This was moved.{' '}
          <Link href={`/clinic/bookings/${b.movedTo}`} className="textlink">
            See the new booking
          </Link>
        </p>
      ) : null}
      <div className="panel mb-section grid items-center gap-x-8 gap-y-2 p-pad sm:grid-cols-[auto_minmax(0,1fr)]">
        <p className={`num text-7xl leading-none font-bold tracking-tight ${live ? '' : 'text-mute line-through'}`}>
          <span className="sr-only">Queue number </span>
          {queueLabel(b.queue_number)}
        </p>
        <div>
          <p className="text-lg font-semibold">{showDay(b.local_date)}</p>
          <p className="text-mute">
            {showRange(b.start_at, b.end_at)}, {b.display_name}
          </p>
        </div>
      </div>
      <Facts
        items={[
          [
            'Status',
            <Status key="s" tone={tone}>
              {text}
            </Status>,
          ],
          ['Patient', <Link key="p" href={`/clinic/patients/${b.patient_id}`} className="textlink">{`${b.full_name}, ${b.patient_number}`}</Link>],
          [
            'Session',
            <Link key="x" href={`/clinic/sessions/${b.session_id}`} className="textlink">
              See session
            </Link>,
          ],
          ['Room', b.location],
          ['How booked', SOURCE[b.booking_source]],
          ['Booked on', showStamp(b.created_at)],
          ['Note', b.internal_notes],
          [
            'Moved from',
            b.rescheduled_from_id ? (
              <Link key="m" href={`/clinic/bookings/${b.rescheduled_from_id}`} className="textlink">
                Earlier booking
              </Link>
            ) : null,
          ],
          ['Reason for move', b.reschedule_reason],
          ['Cancelled because', b.cancellation_reason],
        ]}
      />
      {live ? (
        <section className="mt-section">
          <h2>Patient’s page</h2>
          <p className="mt-1 mb-4 text-mute">The patient can follow the queue on their phone.</p>
          <CopyLink action={trackingLink} id={b.id} ask="Create link" />
        </section>
      ) : null}
      {messages.length ? (
        <section className="mt-section">
          <h2 className="mb-3">Messages</h2>
          <MessageList rows={messages} open={user.role === 'MANAGER'} />
        </section>
      ) : null}
    </>
  );
}
