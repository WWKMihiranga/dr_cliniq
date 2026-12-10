import { Download, Printer } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Figures } from '@/components/billing/lists';
import { ReportTable } from '@/components/billing/report-table';
import { ReportTabs } from '@/components/billing/report-tabs';
import { FilterDays, FilterSelect, Filters } from '@/components/ui/filters';
import { Empty, link, one, PageHead, Pager } from '@/components/ui/page';
import { METHOD } from '@/lib/labels';
import { rupees } from '@/lib/money';
import { isReport, REPORTS, reportsFor } from '@/lib/reports';
import { showRangeOfDays } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { takers } from '@/server/billing/payments';
import { buildReport, rangeOf } from '@/server/billing/reports';
import type { PayMethod } from '@/server/db/clinic-types';

export const metadata: Metadata = { title: 'Reports' };
const SHOWN = 100;

export default async function Page({ params, searchParams }: PageProps<'/clinic/reports/[kind]'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const { kind } = await params;
  if (!isReport(kind)) notFound();
  if (!reportsFor(user.role).includes(kind)) redirect('/clinic');
  const query = await searchParams;
  const range = rangeOf(one(query.from), one(query.to));
  const m = one(query.method);
  const method = kind === 'money' && m && m in METHOD ? (m as PayMethod) : undefined;
  const by = kind === 'money' ? uuid.safeParse(one(query.by)).data : undefined;
  const [r, people] = await Promise.all([buildReport(user, kind, { ...range, method, by }, 'screen'), kind === 'money' ? takers(user) : []]);
  const path = `/clinic/reports/${kind}`;
  const keep = { ...range, method, by };
  // The rows are already loaded for the screen, so a page is only a slice of them.
  const last = Math.max(1, Math.ceil(r.rows.length / SHOWN));
  const page = Math.min(last, Math.max(1, Math.floor(Number(one(query.page))) || 1));
  const slice = { ...r, rows: r.rows.slice((page - 1) * SHOWN, page * SHOWN) };
  return (
    <>
      <PageHead title="Reports" sub={showRangeOfDays(range.from, range.to)} />
      <ReportTabs role={user.role} at={kind} />
      <Filters tour="report-days" action={path}>
        <FilterDays from={range.from} to={range.to} />
        {kind === 'money' ? (
          <>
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
          </>
        ) : null}
      </Filters>
      <h2 className="sr-only">{REPORTS[kind]}</h2>
      <Figures items={r.summary.map((s) => ({ label: s.label, value: s.as === 'money' ? rupees(s.value) : s.value }))} />
      {r.rows.length ? (
        <>
          {/* Two short downloads side by side on a phone, printing under them; one row from tablet up. */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-tour="report-download">
            <a href={link(`${path}/file`, { ...keep, as: 'xlsx' })} download className="btn btn-plain">
              <Download className="size-4" aria-hidden /> Excel
            </a>
            <a href={link(`${path}/file`, { ...keep, as: 'csv' })} download className="btn btn-plain">
              <Download className="size-4" aria-hidden /> CSV
            </a>
            <a href={link(`/print/report/${kind}`, keep)} target="_blank" rel="noreferrer" className="btn btn-plain col-span-2 sm:col-span-1">
              <Printer className="size-4" aria-hidden /> Print or PDF
            </a>
          </div>
          <ReportTable r={slice} />
          <Pager path={path} query={keep} page={page} total={r.rows.length} size={SHOWN} />
          {r.cut ? (
            <p className="mt-3 text-mute">
              There are more than {r.rows.length.toLocaleString('en')} rows. The screen and the files stop there. Choose fewer days to see the rest.
            </p>
          ) : null}
        </>
      ) : (
        <Empty>Nothing in these days.</Empty>
      )}
      {r.note ? <p className="mt-4 text-sm text-mute">{r.note}</p> : null}
    </>
  );
}
