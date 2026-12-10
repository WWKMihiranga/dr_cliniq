import type { Metadata } from 'next';
import { MonthGrid, monthFrom } from '@/components/clinic/month-grid';
import { SessionDays } from '@/components/clinic/session-list';
import { Stepper } from '@/components/clinic/stepper';
import { Empty, link, one, PageHead } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { addDays, isDate, monthStart, shiftMonth, showDay, showMonth, today, weekStart } from '@/lib/time';
import { requireDoctor } from '@/server/clinic/access';
import { listSessions } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'Calendar' };
const PATH = '/clinic/calendar';

export default async function Page({ searchParams }: PageProps<'/clinic/calendar'>) {
  const { user, doctor } = await requireDoctor();
  const query = await searchParams;
  const asked = one(query.d);
  const day = isDate(asked) ? asked : today();
  const month = one(query.view) === 'month';
  const from = month ? monthFrom(day) : weekStart(day);
  const to = addDays(from, month ? 41 : 6);
  const rows = await listSessions(user, { from, to, doctorId: doctor.id, limit: month ? 500 : undefined });
  return (
    <>
      <PageHead title="Calendar" />
      <Tabs
        tour="calendar-view"
        label="View"
        items={[
          { href: link(PATH, { d: day }), text: 'Week', active: !month },
          { href: link(PATH, { view: 'month', d: day }), text: 'Month', active: month },
        ]}
      />
      {month ? (
        <>
          <Stepper
            unit="month"
            label={showMonth(day)}
            prev={link(PATH, { view: 'month', d: shiftMonth(day, -1) })}
            next={link(PATH, { view: 'month', d: shiftMonth(day, 1) })}
            now={monthStart(day) === monthStart(today()) ? undefined : link(PATH, { view: 'month' })}
          />
          <MonthGrid day={day} rows={rows.filter((r) => r.status !== 'CANCELLED')} show="time" hrefFor={(d) => link(PATH, { d })} />
        </>
      ) : (
        <>
          <Stepper
            unit="week"
            label={`${showDay(from)} to ${showDay(to)}`}
            prev={link(PATH, { d: addDays(from, -7) })}
            next={link(PATH, { d: addDays(from, 7) })}
            now={from === weekStart(today()) ? undefined : PATH}
          />
          <div data-tour="calendar-list">{rows.length ? <SessionDays rows={rows} hideDoctor /> : <Empty>You have no sessions this week.</Empty>}</div>
        </>
      )}
    </>
  );
}
