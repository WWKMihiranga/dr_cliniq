import type { Metadata } from 'next';
import Link from 'next/link';
import { MessageList, Totals } from '@/components/clinic/message-list';
import { FilterDays, FilterSelect, Filters, MoreFilters } from '@/components/ui/filters';
import { Empty, one, PageHead, Pager } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { SMS_EVENT, SMS_STATUS } from '@/lib/labels';
import { addDays, isDate, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { getPatient } from '@/server/clinic/patients';
import type { SmsEvent } from '@/server/db/clinic-types';
import type { SmsStatus } from '@/server/db/types';
import { listMessages, SMS_PAGE } from '@/server/sms/outbox';

export const metadata: Metadata = { title: 'Messages' };
const PATH = '/clinic/messages';

export default async function Page({ searchParams }: PageProps<'/clinic/messages'>) {
  const user = await requireClinic('MANAGER');
  const query = await searchParams;
  const from = isDate(one(query.from)) ? (one(query.from) as string) : addDays(today(), -29);
  const to = isDate(one(query.to)) ? (one(query.to) as string) : today();
  const e = one(query.event);
  const s = one(query.status);
  const event = e && e in SMS_EVENT ? (e as SmsEvent) : undefined;
  const status = s && s in SMS_STATUS ? (s as SmsStatus) : undefined;
  // From a patient's page: only their messages.
  const patient = uuid.safeParse(one(query.patient)).success ? await getPatient(user, one(query.patient) as string) : null;
  const { items, totals, page } = await listMessages(user.schema, { from, to, event, status, patientId: patient?.id, page: Number(one(query.page)) || 1 });
  return (
    <>
      <PageHead
        title="Messages"
        sub={
          patient ? (
            <>
              SMS sent to {patient.full_name}.{' '}
              <Link href={PATH} className="textlink">
                Show everyone
              </Link>
            </>
          ) : (
            'SMS sent to patients'
          )
        }
        back={patient ? { href: `/clinic/patients/${patient.id}`, label: patient.full_name } : undefined}
      />
      <Tabs
        tour="messages-tabs"
        label="Messages"
        items={[
          { href: PATH, text: 'History', active: true },
          { href: `${PATH}/settings`, text: 'Settings', active: false },
        ]}
      />
      <Filters action={PATH} hidden={{ patient: patient?.id }}>
        <MoreFilters active={Boolean(event || status || one(query.from) || one(query.to))}>
          <FilterDays from={from} to={to} />
          <FilterSelect
            name="event"
            label="Kind"
            value={event}
            options={[{ value: '', label: 'All kinds' }, ...Object.entries(SMS_EVENT).map(([value, label]) => ({ value, label }))]}
          />
          <FilterSelect
            name="status"
            label="Status"
            value={status}
            options={[
              { value: '', label: 'Any status' },
              ...Object.entries(SMS_STATUS).map(([value, [, label]]) => ({ value, label: value === 'SKIPPED' ? 'Left out' : label })),
            ]}
          />
        </MoreFilters>
      </Filters>
      <Totals t={totals} />
      <div data-tour="messages-list">{items.length ? <MessageList rows={items} open /> : <Empty>No messages in these days.</Empty>}</div>
      <Pager path={PATH} query={{ from, to, event, status, patient: patient?.id }} page={page} total={totals.total} size={SMS_PAGE} />
    </>
  );
}
