import { ArrowRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SessionLine } from '@/components/clinic/session-list';
import { Empty, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { showDay, today } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { ownDoctor } from '@/server/clinic/access';
import { listDoctors } from '@/server/clinic/doctors';
import { listSessions } from '@/server/clinic/sessions';
import { unsigned } from '@/server/clinical/visits';
import { listInvites, listStaff } from '@/server/platform/staff';

export const metadata: Metadata = { title: 'Home' };

export default async function Page() {
  const user = await requireClinic();
  const hello = `Hello, ${user.name.split(' ')[0]}`;
  const day = today();

  if (user.role === 'CASHIER') return <PageHead title={hello} sub="Your account is ready. Bills will appear here when billing opens." />;

  if (user.role === 'DOCTOR') {
    const doctor = await ownDoctor(user);
    if (!doctor) return <PageHead title={hello} sub="Your doctor profile is not active. Please speak to your manager." />;
    const [rows, open] = await Promise.all([listSessions(user, { from: day, to: day, doctorId: doctor.id }), unsigned(user, doctor)]);
    return (
      <>
        <PageHead title={hello} sub={showDay(day)} />
        <h2 className="mb-3">Your sessions today</h2>
        {rows.length ? (
          <ul className="panel rows">
            {rows.map((r) => (
              <li key={r.id}>
                <SessionLine s={r} hideDoctor href={r.status === 'CANCELLED' ? undefined : `/clinic/sessions/${r.id}/queue`} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>You have no sessions today.</Empty>
        )}
        {open.length ? (
          <section className="mt-9">
            <h2 className="mb-3">Not signed yet</h2>
            <ul className="panel rows">
              {open.map((v) => (
                <li key={v.id}>
                  <Link href={`/clinic/visits/${v.id}`} className="flex flex-wrap justify-between gap-x-4 px-5 py-3.5 hover:bg-base-200">
                    <span className="font-semibold">{v.full_name}</span>
                    <span className="text-mute">{showDay(v.local_date)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </>
    );
  }

  const [sessions, doctors] = await Promise.all([
    listSessions(user, { from: day, to: day, statuses: ['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED', 'CLOSED'] }),
    listDoctors(user, { active: true }),
  ]);
  const [staff, invites] = user.role === 'MANAGER' ? await Promise.all([listStaff(user.tenantId), listInvites(user.tenantId)]) : [[], []];
  const team = staff.filter((s) => s.active && s.role !== 'MANAGER').length;
  const setup = user.role === 'MANAGER' && (!doctors.length || (!team && !invites.length));
  return (
    <>
      <PageHead title={hello} sub={showDay(day)}>
        {doctors.length ? (
          <Link href="/clinic/bookings/new" className="btn btn-primary">
            <Plus className="size-4" aria-hidden /> New booking
          </Link>
        ) : null}
      </PageHead>
      {setup ? (
        <section className="mb-9">
          <h2 className="mb-3">Get started</h2>
          <ol className="panel rows">
            {(
              [
                ['/clinic/doctors/new', 'Add a doctor', 'Then set their weekly hours.', doctors.length > 0],
                ['/clinic/staff', 'Invite your team', invites.length ? 'Waiting for them to join.' : 'Your receptionist and cashier.', team > 0],
              ] as const
            ).map(([href, title, text, done]) => (
              <li key={href}>
                <Link href={href} className="nudge flex items-center justify-between gap-4 p-5 hover:bg-base-200">
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="text-mute">{text}</span>
                  </span>
                  {done ? <Status tone="good">Done</Status> : <ArrowRight className="size-5 flex-none" aria-hidden />}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <h2 className="mb-3">Today</h2>
      {sessions.length ? (
        <ul className="panel rows">
          {sessions.map((s) => (
            <li key={s.id}>
              <SessionLine s={s} href={['OPEN', 'PAUSED', 'DELAYED'].includes(s.status) ? `/clinic/sessions/${s.id}/queue` : `/clinic/sessions/${s.id}`} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No sessions today.</Empty>
      )}
    </>
  );
}
