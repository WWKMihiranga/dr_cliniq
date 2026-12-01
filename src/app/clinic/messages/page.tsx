import type { Metadata } from 'next';
import { MessageList, Totals } from '@/components/clinic/message-list';
import { FilterDate, FilterSelect, Filters, MoreFilters } from '@/components/ui/filters';
import { Empty, one, PageHead, Pager } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { SMS_EVENT, SMS_STATUS } from '@/lib/labels';
import { addDays, isDate, today } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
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
  const { items, totals, page } = await listMessages(user.schema, { from, to, event, status, page: Number(one(query.page)) || 1 });
  return (
    <>
      <PageHead title="Messages" sub="SMS sent to patients" />
      <Tabs
        label="Messages"
        items={[
          { href: PATH, text: 'History', active: true },
          { href: `${PATH}/settings`, text: 'Settings', active: false },
        ]}
      />
      <Filters action={PATH}>
        <MoreFilters active={Boolean(event || status || one(query.from) || one(query.to))}>
          <FilterDate name="from" label="From" value={from} />
          <FilterDate name="to" label="To" value={to} />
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
      {items.length ? <MessageList rows={items} open /> : <Empty>No messages in these days.</Empty>}
      <Pager path={PATH} query={{ from, to, event, status }} page={page} total={totals.total} size={SMS_PAGE} />
    </>
  );
}
