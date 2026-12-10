import { ArrowRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Figures, WaitList } from '@/components/billing/lists';
import { SessionLine } from '@/components/clinic/session-list';
import { Empty, Notice, PAPERS, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { dbCents, rupees } from '@/lib/money';
import { showDay, today } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { waitingToPay } from '@/server/billing/bills';
import { todayMoney } from '@/server/billing/overview';
import { readSettings } from '@/server/billing/settings';
import { ownDoctor } from '@/server/clinic/access';
import { listDoctors } from '@/server/clinic/doctors';
import { listSessions } from '@/server/clinic/sessions';
import { unsigned } from '@/server/clinical/visits';
import { listInvites, listStaff } from '@/server/platform/staff';

export const metadata: Metadata = { title: 'Home' };

const Money = ({ money }: { money: Awaited<ReturnType<typeof todayMoney>> }) => (
  <Figures
    items={[
      { label: 'Taken today', value: rupees(money.taken), sub: dbCents(money.refunds) > 0n ? `${rupees(money.refunds)} given back` : undefined },
      { label: 'Cash', value: rupees(money.cash) },
      { label: 'Card', value: rupees(money.card) },
      { label: 'Bank transfer', value: rupees(money.bank) },
    ]}
  />
);

export default async function Page() {
  const user = await requireClinic();
  // "Dr Ruwan Silva" is greeted as Ruwan, not as Dr.
  const hello = `Hello, ${user.name.split(' ').find((w) => !/^(dr|prof|rev|mr|mrs|ms|miss)\.?$/i.test(w)) ?? user.name}`;
  const day = today();

  if (user.role === 'CASHIER') {
    const [money, waiting] = await Promise.all([todayMoney(user), waitingToPay(user, { when: 'today' })]);
    return (
      <>
        <PageHead title={hello} sub={showDay(day)}>
          <Link href="/clinic/cashier/bill" className="btn btn-primary">
            <Plus className="size-4" aria-hidden /> New bill
          </Link>
        </PageHead>
        <Money money={money} />
        <h2 className="mb-3">Waiting to pay</h2>
        {waiting.length ? <WaitList rows={waiting.slice(0, 8)} /> : <Empty>Nobody is waiting to pay.</Empty>}
        {waiting.length > 8 ? (
          <Link href="/clinic/cashier" className="textlink mt-2 inline-block py-2">
            See all {waiting.length}
          </Link>
        ) : null}
      </>
    );
  }

  if (user.role === 'DOCTOR') {
    const doctor = await ownDoctor(user);
    if (!doctor) return <PageHead title={hello} sub="Your doctor profile is not active. Please speak to your manager." />;
    const [rows, open] = await Promise.all([listSessions(user, { from: day, to: day, doctorId: doctor.id }), unsigned(user, doctor)]);
    return (
      <>
        {doctor.credential_review_status === 'VERIFIED' ? null : <Notice warn>{PAPERS}</Notice>}
        <PageHead title={hello} sub={showDay(day)} />
        <h2 className="mb-3">Your sessions today</h2>
        {rows.length ? (
          <ul className="panel rows" data-tour="my-sessions">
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
          <section className="mt-section" data-tour="unsigned">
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
  const boss = user.role === 'MANAGER';
  const [staff, invites, settings, money] = boss
    ? await Promise.all([listStaff(user.tenantId), listInvites(user.tenantId), readSettings(user), todayMoney(user)])
    : [[], [], null, null];
  const team = staff.filter((s) => s.active && s.role !== 'MANAGER').length;
  const setup = boss && (!doctors.length || (!team && !invites.length) || !settings?.address);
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
        <section className="mb-section">
          <h2 className="mb-3">Get started</h2>
          <ol className="panel rows">
            {(
              [
                ['/clinic/doctors/new', 'Add a doctor', 'Then set their weekly hours.', doctors.length > 0],
                ['/clinic/staff', 'Invite your team', invites.length ? 'Waiting for them to join.' : 'Your receptionist and cashier.', team > 0],
                ['/clinic/settings', 'Add your clinic’s address and phone', 'Printed on prescriptions and bills.', Boolean(settings?.address)],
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
      {money && !setup ? (
        <div data-tour="money">
          <Money money={money} />
        </div>
      ) : null}
      <h2 className="mb-3">Today</h2>
      {sessions.length ? (
        <ul className="panel rows" data-tour="today">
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
