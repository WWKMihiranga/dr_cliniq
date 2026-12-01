import type { Metadata } from 'next';
import { Figures, PaymentList } from '@/components/billing/lists';
import { FilterDays, FilterSelect, Filters, MoreFilters, SearchInput } from '@/components/ui/filters';
import { Empty, one, PageHead, Pager } from '@/components/ui/page';
import { Tabs } from '@/components/ui/tabs';
import { METHOD } from '@/lib/labels';
import { rupees } from '@/lib/money';
import { addDays, isDate, today } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { listPayments, PAGE, takers } from '@/server/billing/payments';
import type { PayMethod } from '@/server/db/clinic-types';

export const metadata: Metadata = { title: 'Payments' };
const PATH = '/clinic/bills/payments';

export default async function Page({ searchParams }: PageProps<'/clinic/bills/payments'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const query = await searchParams;
  const q = one(query.q);
  const m = one(query.method);
  const method = m && m in METHOD ? (m as PayMethod) : undefined;
  const by = uuid.safeParse(one(query.by)).data;
  const from = isDate(one(query.from)) ? (one(query.from) as string) : addDays(today(), -29);
  const to = isDate(one(query.to)) ? (one(query.to) as string) : today();
  const [{ items, totals, page }, people] = await Promise.all([
    listPayments(user, { q, from, to, method, by, page: Number(one(query.page)) || 1 }),
    takers(user),
  ]);
  return (
    <>
      <PageHead title="Bills" />
      <Tabs
        label="Bills"
        items={[
          { href: '/clinic/bills', text: 'Bills', active: false },
          { href: PATH, text: 'Payments', active: true },
        ]}
      />
      <Filters action={PATH}>
        <SearchInput label="Patient, receipt or slip number" value={q} />
        <MoreFilters active={Boolean(method || by || one(query.from) || one(query.to))}>
          <FilterSelect
            name="method"
            label="How"
            value={method}
            options={[{ value: '', label: 'Any kind' }, ...Object.entries(METHOD).map(([value, label]) => ({ value, label }))]}
          />
          <FilterSelect
            name="by"
            label="Taken by"
            value={by}
            options={[{ value: '', label: 'Anyone' }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
          />
          <FilterDays from={from} to={to} />
        </MoreFilters>
      </Filters>
      <Figures
        items={[
          { label: 'Payments', value: String(totals.n) },
          { label: 'Taken', value: rupees(totals.taken) },
        ]}
      />
      {items.length ? <PaymentList rows={items} /> : <Empty>No payments match.</Empty>}
      <Pager path={PATH} query={{ q, from, to, method, by }} page={page} total={totals.n} size={PAGE} />
    </>
  );
}
