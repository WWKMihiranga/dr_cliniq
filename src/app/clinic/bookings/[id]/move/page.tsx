import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { MoveForm } from '@/components/clinic/booking-forms';
import { SessionPicker } from '@/components/clinic/session-picker';
import { link, one, PageHead } from '@/components/ui/page';
import { isDate, showDay, showRange, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { getBooking } from '@/server/clinic/bookings';
import { listDoctors } from '@/server/clinic/doctors';
import { bookableSessions, getSession } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'Move booking' };

export default async function Page({ params, searchParams }: PageProps<'/clinic/bookings/[id]/move'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const id = uuid.safeParse((await params).id);
  const b = id.success ? await getBooking(user, id.data) : null;
  if (!b) notFound();
  if (b.status !== 'CONFIRMED' || b.checked_in_at) redirect(`/clinic/bookings/${b.id}`);
  const query = await searchParams;
  const path = `/clinic/bookings/${b.id}/move`;
  const chosen = uuid.safeParse(one(query.session)).data;
  const target = chosen ? await getSession(user, chosen) : undefined;
  if (target) {
    return (
      <div className="max-w-2xl">
        <PageHead title="Move to this?" sub={b.full_name} back={{ href: path, label: 'Change time' }} />
        <dl className="panel rows">
          <div className="px-5 py-4">
            <dt className="text-sm text-mute">From</dt>
            <dd>
              {showDay(b.local_date)}, {showRange(b.start_at, b.end_at)}, {b.display_name}
            </dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-sm text-mute">To</dt>
            <dd className="text-lg font-semibold">
              {showDay(target.local_date)}, {showRange(target.start_at, target.end_at)}, {target.display_name}
            </dd>
          </div>
        </dl>
        <MoveForm id={b.id} sessionId={target.id} formKey={randomUUID()} />
      </div>
    );
  }
  const asked = one(query.from);
  const from = isDate(asked) && asked > today() ? asked : today();
  const until = one(query.to);
  const to = isDate(until) && until >= from ? until : undefined;
  const doctorId = query.doctor === undefined ? b.doctor_id : uuid.safeParse(one(query.doctor)).data;
  const [rows, doctors] = await Promise.all([bookableSessions(user, { doctorId, from, to, except: b.session_id }), listDoctors(user, { active: true })]);
  return (
    <>
      <PageHead title="Move to when?" sub={`${b.full_name}, now ${showDay(b.local_date)}`} back={{ href: `/clinic/bookings/${b.id}`, label: 'Booking' }} />
      <SessionPicker
        rows={rows}
        doctors={doctors}
        action={path}
        hidden={{}}
        doctorId={doctorId}
        from={from}
        to={to}
        hrefFor={(s) => link(path, { session: s })}
      />
    </>
  );
}
