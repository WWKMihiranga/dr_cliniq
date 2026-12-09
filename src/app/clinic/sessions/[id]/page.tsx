import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { dropSession } from '@/app/clinic/desk-actions';
import { startQueue } from '@/app/clinic/queue-actions';
import { BookingList } from '@/components/clinic/booking-list';
import { LateDialog } from '@/components/clinic/late-dialog';
import { Act } from '@/components/ui/act';
import { Confirm } from '@/components/ui/confirm';
import { Empty, Facts, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { SESSION } from '@/lib/labels';
import { showPhone } from '@/lib/phone';
import { showDay, showRange, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listBookings } from '@/server/clinic/bookings';
import { getSession, stillToTell } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'Session' };

export default async function Page({ params }: PageProps<'/clinic/sessions/[id]'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const id = uuid.safeParse((await params).id);
  const s = id.success ? await getSession(user, id.data) : undefined;
  if (!s) notFound();
  const [{ items }, untold] = await Promise.all([listBookings(user, { sessionId: s.id, all: true }), s.status === 'CANCELLED' ? stillToTell(user, s.id) : []]);
  const now = new Date();
  const changeable = user.role === 'MANAGER' && s.status === 'SCHEDULED' && s.start_at > now;
  const todays = s.local_date === today();
  const running = ['OPEN', 'PAUSED', 'DELAYED', 'CLOSED'].includes(s.status);
  const taking = !['CLOSED', 'CANCELLED'].includes(s.status) && s.end_at > now && s.booked < s.capacity;
  return (
    <>
      <PageHead
        title={s.display_name}
        sub={
          <>
            {showDay(s.local_date)}, {showRange(s.start_at, s.end_at)}
          </>
        }
        back={{ href: `/clinic/sessions?d=${s.local_date}`, label: 'Sessions' }}
      >
        {changeable ? (
          <>
            <Confirm
              trigger="Cancel session"
              title="Cancel this session?"
              body={
                s.booked
                  ? `${s.booked} booking${s.booked === 1 ? '' : 's'} will be cancelled too. Patients with SMS on get a message. Please phone the others.`
                  : 'Nobody is booked.'
              }
              reason="Why?"
              confirm="Cancel session"
              danger
              hidden={{ id: s.id }}
              action={dropSession}
            />
            <Link href={`/clinic/sessions/${s.id}/edit`} className="btn btn-plain">
              Change
            </Link>
          </>
        ) : null}
        {s.status === 'SCHEDULED' && todays ? (
          <>
            <LateDialog id={s.id} />
            <Act action={startQueue} hidden={{ id: s.id }} className="btn btn-primary">
              Start session
            </Act>
          </>
        ) : null}
        {running ? (
          <Link href={`/clinic/sessions/${s.id}/queue`} className="btn btn-primary">
            See queue
          </Link>
        ) : null}
        {taking ? (
          <Link href={`/clinic/bookings/new?session=${s.id}`} className={todays ? 'btn btn-plain' : 'btn btn-primary'}>
            <Plus className="size-4" aria-hidden /> Book a patient
          </Link>
        ) : null}
      </PageHead>
      <Facts
        items={[
          [
            'Status',
            <Status key="s" tone={SESSION[s.status][0]}>
              {SESSION[s.status][1]}
            </Status>,
          ],
          ['Booked', `${s.booked} of ${s.capacity}`],
          ['Minutes each', String(s.expected_duration_minutes)],
          ['Room', s.location],
          ['Note', s.internal_notes],
          ['Cancelled because', s.cancellation_reason],
        ]}
      />
      {untold.length ? (
        <section className="mt-section">
          <h2>Phone these patients</h2>
          <p className="mt-1 mb-3 text-mute">No text message reached them about the cancellation.</p>
          <ul className="panel rows">
            {untold.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
                <span>
                  <span className="num font-semibold">{String(u.queue_number).padStart(3, '0')}</span> {u.full_name}
                </span>
                {u.phone ? (
                  <a href={`tel:${u.phone}`} className="num textlink inline-block py-2">
                    {showPhone(u.phone)}
                  </a>
                ) : (
                  <span className="text-mute">No phone</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <h2 className="mt-section mb-3">Bookings</h2>
      {items.length ? <BookingList rows={items} show="patient" /> : <Empty>Nobody is booked yet.</Empty>}
    </>
  );
}
