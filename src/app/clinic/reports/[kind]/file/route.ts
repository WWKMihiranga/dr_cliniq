import type { NextRequest } from 'next/server';
import { brand } from '@/config/brand';
import { METHOD } from '@/lib/labels';
import { csvOf, isReport, REPORTS, reportsFor } from '@/lib/reports';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { excelOf } from '@/server/billing/excel';
import { buildReport, rangeOf } from '@/server/billing/reports';
import type { PayMethod } from '@/server/db/clinic-types';

/** Files are made here, so a phone never has to. Every download is written to the history. */
export async function GET(request: NextRequest, { params }: RouteContext<'/clinic/reports/[kind]/file'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const { kind } = await params;
  if (!isReport(kind) || !reportsFor(user.role).includes(kind)) return new Response('Not found', { status: 404 });
  const q = request.nextUrl.searchParams;
  const as = q.get('as') === 'xlsx' ? 'xlsx' : 'csv';
  const m = q.get('method');
  const r = await buildReport(
    user,
    kind,
    {
      ...rangeOf(q.get('from') ?? undefined, q.get('to') ?? undefined),
      method: kind === 'money' && m && m in METHOD ? (m as PayMethod) : undefined,
      by: kind === 'money' ? uuid.safeParse(q.get('by')).data : undefined,
    },
    as,
  );
  const name = `${brand.name.toLowerCase().replaceAll(' ', '-')}-${REPORTS[kind].toLowerCase().replaceAll(' ', '-')}-${r.from}-to-${r.to}.${as}`;
  const body = as === 'csv' ? csvOf(r) : new Uint8Array(await excelOf(r, user.clinicName));
  return new Response(body, {
    headers: {
      'Content-Type': as === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
