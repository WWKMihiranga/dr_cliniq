import type { Metadata } from 'next';
import { SessionDays } from '@/components/clinic/session-list';
import { Stepper } from '@/components/clinic/stepper';
import { Empty, link, one, PageHead } from '@/components/ui/page';
import { addDays, isDate, showDay, today, weekStart } from '@/lib/time';
import { requireDoctor } from '@/server/clinic/access';
import { listSessions } from '@/server/clinic/sessions';

export const metadata: Metadata = { title: 'Calendar' };
const PATH = '/clinic/calendar';

export default async function Page({ searchParams }: PageProps<'/clinic/calendar'>) {
  const { user, doctor } = await requireDoctor();
  const asked = one((await searchParams).d);
  const from = weekStart(isDate(asked) ? asked : today());
  const rows = await listSessions(user, { from, to: addDays(from, 6), doctorId: doctor.id });
  return (
    <>
      <PageHead title="Calendar" />
      <Stepper
        unit="week"
        label={`${showDay(from)} to ${showDay(addDays(from, 6))}`}
        prev={link(PATH, { d: addDays(from, -7) })}
        next={link(PATH, { d: addDays(from, 7) })}
        now={from === weekStart(today()) ? undefined : PATH}
      />
      {rows.length ? <SessionDays rows={rows} hideDoctor /> : <Empty>You have no sessions this week.</Empty>}
    </>
  );
}
