import type { Metadata } from 'next';
import { BillList, Figures } from '@/components/billing/lists';
import { FilterDays, FilterSelect, Filters, MoreFilters, SearchInput } from '@/components/ui/filters';
import { Empty, one, PageHead, Pager } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { SETTLEMENT } from '@/lib/labels';
import { rupees } from '@/lib/money';
import { addDays, isDate, today } from '@/lib/time';
import { requireClinic } from '@/server/auth/session';
import { type BillFilter, listBills, PAGE } from '@/server/billing/bills';

export const metadata: Metadata = { title: 'Bills' };
const PATH = '/clinic/bills';

export default async function Page({ searchParams }: PageProps<'/clinic/bills'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const query = await searchParams;
  const q = one(query.q);
  const s = one(query.state);
  const state = s === 'OPEN' || (s && s in SETTLEMENT) ? (s as BillFilter['state']) : undefined;
  const from = isDate(one(query.from)) ? (one(query.from) as string) : addDays(today(), -29);
  const to = isDate(one(query.to)) ? (one(query.to) as string) : today();
  const { items, totals, page } = await listBills(user, { q, from, to, state, page: Number(one(query.page)) || 1 });
  return (
    <>
      <PageHead title="Bills" />
      <Tabs
        tour="bills-tabs"
        label="Bills"
        items={[
          { href: PATH, text: 'Bills', active: true },
          { href: `${PATH}/payments`, text: 'Payments', active: false },
        ]}
      />
      <Filters tour="bills-filters" action={PATH}>
        <SearchInput label="Patient or bill number" value={q} />
        <MoreFilters active={Boolean(state || one(query.from) || one(query.to))}>
          <FilterSelect
            name="state"
            label="Status"
            value={state}
            options={[
              { value: '', label: 'All bills' },
              { value: 'OPEN', label: 'Left to pay' },
              ...Object.entries(SETTLEMENT).map(([value, [, label]]) => ({ value, label })),
            ]}
          />
          <FilterDays from={from} to={to} />
        </MoreFilters>
      </Filters>
      <Figures
        items={[
          { label: 'Bills', value: String(totals.n) },
          { label: 'Billed', value: rupees(totals.billed) },
          { label: 'Left to pay', value: rupees(totals.owed) },
        ]}
      />
      <div data-tour="bills-list">{items.length ? <BillList rows={items} /> : <Empty>No bills match.</Empty>}</div>
      <Pager path={PATH} query={{ q, from, to, state }} page={page} total={totals.n} size={PAGE} />
    </>
  );
}
