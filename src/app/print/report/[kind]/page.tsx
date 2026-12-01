import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ReportTable } from '@/components/billing/report-table';
import { PrintButton } from '@/components/print-button';
import { one } from '@/components/ui/page';
import { METHOD } from '@/lib/labels';
import { rupees } from '@/lib/money';
import { isReport, REPORTS, reportsFor } from '@/lib/reports';
import { showRangeOfDays, showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { buildReport, rangeOf } from '@/server/billing/reports';
import type { PayMethod } from '@/server/db/clinic-types';

export const metadata: Metadata = { title: 'Report', robots: { index: false } };

export default async function Page({ params, searchParams }: PageProps<'/print/report/[kind]'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const { kind } = await params;
  if (!isReport(kind)) notFound();
  if (!reportsFor(user.role).includes(kind)) redirect('/clinic');
  const query = await searchParams;
  const m = one(query.method);
  const r = await buildReport(
    user,
    kind,
    {
      ...rangeOf(one(query.from), one(query.to)),
      method: kind === 'money' && m && m in METHOD ? (m as PayMethod) : undefined,
      by: kind === 'money' ? uuid.safeParse(one(query.by)).data : undefined,
    },
    'print',
  );
  return (
    <main
      data-theme="light"
      className={`mx-auto min-h-dvh max-w-5xl bg-white px-5 py-8 text-black sm:px-8 ${r.columns.length > 7 ? 'sheet-wide' : 'sheet-a4'}`}
    >
      <PrintButton />
      <header className="border-b-2 border-black pb-3">
        <h1 className="text-xl">
          {user.clinicName}: {REPORTS[kind]}
        </h1>
        <p>{showRangeOfDays(r.from, r.to)}</p>
      </header>
      <dl className="num my-4 grid grid-cols-2 gap-x-8 gap-y-1 text-sm sm:grid-cols-3">
        {r.summary.map((s) => (
          <div key={s.label} className="flex justify-between gap-3">
            <dt>{s.label}</dt>
            <dd className="font-bold">{s.as === 'money' ? rupees(s.value) : s.value}</dd>
          </div>
        ))}
      </dl>
      <ReportTable r={r} plain />
      <p className="mt-4 text-xs">
        {r.note ? `${r.note} ` : ''}
        {r.cut ? `Only the first ${r.rows.length} rows are shown. ` : ''}Printed {showStamp(new Date())} by {user.name}.
      </p>
    </main>
  );
}
