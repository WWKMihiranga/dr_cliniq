import type { Metadata } from 'next';
import Link from 'next/link';
import { GatewayForm } from '@/components/admin/gateway-form';
import { Help } from '@/components/guide/manual';
import { FilterDate, Filters, SearchInput } from '@/components/ui/filters';
import { Empty, FormLayout, one, PageHead, Pager, pageOf } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { Tabs } from '@/components/ui/tabs';
import { addDays, isDate, today } from '@/lib/time';
import { open } from '@/server/auth/crypto';
import { requireAdmin } from '@/server/auth/session';
import { readGateway, senderSeen, usage } from '@/server/sms/gateway';

export const metadata: Metadata = { title: 'SMS' };
const PATH = '/admin/sms';
const SIZE = 25;

export default async function Page({ searchParams }: PageProps<'/admin/sms'>) {
  await requireAdmin();
  const query = await searchParams;
  const setup = one(query.show) === 'setup';
  const [g, running] = await Promise.all([readGateway(), senderSeen()]);
  const from = isDate(one(query.from)) ? (one(query.from) as string) : addDays(today(), -29);
  const to = isDate(one(query.to)) ? (one(query.to) as string) : today();
  const q = one(query.q);
  const rows = setup ? [] : await usage({ from, to, q });
  const shown = pageOf(rows, one(query.page), SIZE);
  const sum = (k: 'sent' | 'failed' | 'practice' | 'cost') => rows.reduce((n, r) => n + r[k], 0);
  return (
    <>
      <PageHead title="SMS">
        <span className="h1-line">
          <Status tone={g.mode === 'LIVE' ? 'good' : g.mode === 'PRACTICE' ? 'wait' : 'off'}>
            {{ LIVE: 'Live', PRACTICE: 'Practice', OFF: 'Off' }[g.mode]}
          </Status>
        </span>
      </PageHead>
      {running ? null : (
        <p className="mb-6 border-s-4 border-error ps-3">The sender is not running, so nothing is being sent and finished sessions are not closed.</p>
      )}
      <Tabs
        tour="sms-tabs"
        label="SMS"
        items={[
          { href: PATH, text: 'Use', active: !setup },
          { href: `${PATH}?show=setup`, text: 'Set up', active: setup },
        ]}
      />
      {setup ? (
        <FormLayout aside={<Help scope="ADMIN" slug="platform-sms" />}>
          <GatewayForm
            keyEnd={g.api_key_sealed ? open(g.api_key_sealed).slice(-4) : null}
            initial={{
              mode: g.mode,
              provider: g.provider,
              baseUrl: g.base_url,
              userId: g.user_id,
              senderId: g.sender_id,
              unitCost: Number(g.unit_cost).toFixed(2),
              timeout: String(g.timeout_seconds),
            }}
          />
        </FormLayout>
      ) : (
        <>
          <Filters action={PATH}>
            <SearchInput label="Find a clinic" value={q} />
            <FilterDate name="from" label="From" value={from} />
            <FilterDate name="to" label="To" value={to} />
          </Filters>
          <dl className="panel mb-section grid grid-cols-2 sm:grid-cols-4">
            {(
              [
                ['Sent', sum('sent')],
                ['Problems', sum('failed')],
                ['Practice', sum('practice')],
                ['About LKR', sum('cost').toFixed(2)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="px-5 py-4">
                <dt className="text-sm text-mute">{k}</dt>
                <dd className="num text-2xl font-bold">{v}</dd>
              </div>
            ))}
          </dl>
          {rows.length ? (
            <ul className="panel rows">
              {shown.items.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/admin/clinics/${r.id}`}
                    className="grid gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[minmax(0,1fr)_15rem_5rem] sm:items-center"
                  >
                    <span className="font-semibold">{r.clinic_name}</span>
                    <span className="num text-sm text-mute">
                      {r.sent} sent, {r.failed} problems{r.practice ? `, ${r.practice} practice` : ''}
                    </span>
                    <Status tone={r.sms_enabled ? 'good' : 'off'}>{r.sms_enabled ? 'On' : 'Off'}</Status>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No clinic matches that.</Empty>
          )}
          <Pager path={PATH} query={{ from, to, q }} page={shown.page} total={shown.total} size={SIZE} />
        </>
      )}
    </>
  );
}
