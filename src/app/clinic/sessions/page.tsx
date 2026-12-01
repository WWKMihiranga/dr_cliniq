import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SessionDays } from '@/components/clinic/session-list';
import { Stepper } from '@/components/clinic/stepper';
import { FilterSelect, Filters, MoreFilters } from '@/components/ui/filters';
import { Empty, link, one, PageHead } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { SESSION } from '@/lib/labels';
import { addDays, isDate, monthStart, shiftMonth, showDay, showMonth, today, weekStart } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listDoctors } from '@/server/clinic/doctors';
import { listSessions } from '@/server/clinic/sessions';
import type { SessionStatus } from '@/server/db/clinic-types';

export const metadata: Metadata = { title: 'Sessions' };
const PATH = '/clinic/sessions';
const LIVE: SessionStatus[] = ['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED', 'CLOSED'];

export default async function Page({ searchParams }: PageProps<'/clinic/sessions'>) {
  const user = await requireClinic('MANAGER', 'RECEPTIONIST');
  const query = await searchParams;
  const asked = one(query.d);
  const day = isDate(asked) ? asked : today();
  const month = one(query.view) === 'month';
  const doctorId = uuid.safeParse(one(query.doctor)).data;
  const askedStatus = one(query.status);
  const status = askedStatus && askedStatus in SESSION ? (askedStatus as SessionStatus) : undefined;
  const keep = { doctor: doctorId, status, view: month ? 'month' : undefined };
  const from = month ? weekStart(monthStart(day)) : weekStart(day);
  const to = month ? addDays(from, 41) : addDays(from, 6);
  const [rows, doctors] = await Promise.all([listSessions(user, { from, to, doctorId, statuses: status ? [status] : LIVE, limit: 1500 }), listDoctors(user)]);
  return (
    <>
      <PageHead title="Sessions">
        {user.role === 'MANAGER' ? (
          <Link href={link('/clinic/sessions/new', { date: day >= today() ? day : undefined, doctor: doctorId })} className="btn btn-primary">
            <Plus className="size-4" aria-hidden /> Add session
          </Link>
        ) : null}
      </PageHead>
      <Tabs
        label="View"
        items={[
          { href: link(PATH, { ...keep, view: undefined, d: day }), text: 'Week', active: !month },
          { href: link(PATH, { ...keep, view: 'month', d: day }), text: 'Month', active: month },
        ]}
      />
      <Filters action={PATH} hidden={{ view: keep.view, d: day }}>
        <MoreFilters active={Boolean(doctorId || status)}>
          <FilterSelect
            name="doctor"
            label="Doctor"
            value={doctorId}
            options={[{ value: '', label: 'All doctors' }, ...doctors.map((d) => ({ value: d.id, label: d.display_name }))]}
          />
          <FilterSelect
            name="status"
            label="Status"
            value={status}
            options={[{ value: '', label: 'All except cancelled' }, ...Object.entries(SESSION).map(([value, [, label]]) => ({ value, label }))]}
          />
        </MoreFilters>
      </Filters>
      {month ? (
        <>
          <Stepper
            unit="month"
            label={showMonth(day)}
            prev={link(PATH, { ...keep, d: shiftMonth(day, -1) })}
            next={link(PATH, { ...keep, d: shiftMonth(day, 1) })}
            now={monthStart(day) === monthStart(today()) ? undefined : link(PATH, keep)}
          />
          <div className="panel overflow-hidden">
            <div className="grid grid-cols-7 border-b border-base-300 text-center text-sm text-mute" aria-hidden>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
                <span key={w} className="py-2">
                  {w}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => {
                const mine = rows.filter((r) => r.local_date === d);
                const other = monthStart(d) !== monthStart(day);
                return (
                  <Link
                    key={d}
                    href={link(PATH, { ...keep, view: undefined, d })}
                    aria-label={`${showDay(d)}, ${mine.length} session${mine.length === 1 ? '' : 's'}`}
                    className={`min-h-17 border-e border-b border-base-300 p-1.5 hover:bg-base-200 sm:min-h-26 sm:p-2 [&:nth-child(7n)]:border-e-0 [&:nth-child(n+36)]:border-b-0 ${other ? 'bg-base-200 text-mute' : ''}`}
                  >
                    <span
                      className={`num grid size-7 place-items-center rounded-full text-sm ${d === today() ? 'bg-primary font-bold text-primary-content' : ''}`}
                    >
                      {Number(d.slice(8))}
                    </span>
                    {mine.length ? <span className="mt-1 block text-center text-sm font-bold sm:hidden">{mine.length}</span> : null}
                    <span className="mt-1 hidden gap-0.5 text-[0.8125rem] leading-snug sm:grid">
                      {mine.slice(0, 2).map((m) => (
                        <span key={m.id} className="truncate">
                          {m.display_name}
                        </span>
                      ))}
                      {mine.length > 2 ? <span className="text-mute">{mine.length - 2} more</span> : null}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          <Stepper
            unit="week"
            label={`${showDay(from)} to ${showDay(to)}`}
            prev={link(PATH, { ...keep, d: addDays(from, -7) })}
            next={link(PATH, { ...keep, d: addDays(from, 7) })}
            now={from === weekStart(today()) ? undefined : link(PATH, keep)}
          />
          {rows.length ? <SessionDays rows={rows} hrefFor={(id) => `${PATH}/${id}`} /> : <Empty>No sessions this week.</Empty>}
        </>
      )}
    </>
  );
}
