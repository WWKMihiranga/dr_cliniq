import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { MonthGrid, monthFrom } from '@/components/clinic/month-grid';
import { SessionForm } from '@/components/clinic/session-forms';
import { SessionDays } from '@/components/clinic/session-list';
import { Stepper } from '@/components/clinic/stepper';
import { DoctorFilter, FilterSelect, Filters, MoreFilters } from '@/components/ui/filters';
import { Empty, link, one, PageHead } from '@/components/ui/page';
import { SidePanel } from '@/components/ui/side-panel';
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
  const from = month ? monthFrom(day) : weekStart(day);
  const to = month ? addDays(from, 41) : addDays(from, 6);
  const [rows, doctors] = await Promise.all([listSessions(user, { from, to, doctorId, statuses: status ? [status] : LIVE, limit: 1500 }), listDoctors(user)]);
  const working = doctors.filter((d) => d.status === 'ACTIVE');
  // A new session starts on the day being looked at, or today if that has passed.
  const firstDay = isDate(day) && day > today() ? day : today();
  return (
    <>
      <PageHead title="Sessions">
        {user.role === 'MANAGER' ? (
          <SidePanel
            title="Add session"
            sub="For one day only. Regular hours are easier as a weekly schedule on the doctor’s page."
            triggerClass="btn btn-primary"
            trigger={
              <>
                <Plus className="size-4" aria-hidden /> Add session
              </>
            }
          >
            <SessionForm
              doctors={working.map((d) => ({ value: d.id, label: d.display_name }))}
              initial={{
                doctorId: doctorId ?? (working.length === 1 ? (working[0]?.id ?? '') : ''),
                date: firstDay,
                startTime: '',
                endTime: '',
                capacity: '20',
                minutesEach: '10',
              }}
            />
          </SidePanel>
        ) : null}
      </PageHead>
      <Tabs
        tour="sessions-view"
        label="View"
        items={[
          { href: link(PATH, { ...keep, view: undefined, d: day }), text: 'Week', active: !month },
          { href: link(PATH, { ...keep, view: 'month', d: day }), text: 'Month', active: month },
        ]}
      />
      <Filters action={PATH} hidden={{ view: keep.view, d: day }}>
        <DoctorFilter doctors={doctors} value={doctorId} />
        <MoreFilters active={Boolean(status)}>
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
          <MonthGrid day={day} rows={rows} show="doctor" hrefFor={(d) => link(PATH, { ...keep, view: undefined, d })} />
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
          <div data-tour="sessions-list">
            {rows.length ? <SessionDays rows={rows} hrefFor={(id) => `${PATH}/${id}`} /> : <Empty>No sessions this week.</Empty>}
          </div>
        </>
      )}
    </>
  );
}
