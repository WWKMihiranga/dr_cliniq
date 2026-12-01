import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/print-button';
import { METHOD } from '@/lib/labels';
import { dbCents, rupees } from '@/lib/money';
import { showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { readReceipt } from '@/server/billing/bills';

export const metadata: Metadata = { title: 'Receipt', robots: { index: false } };

/** Narrow, so it fits an 80 mm receipt printer as well as A4. */
export default async function Page({ params }: PageProps<'/print/receipt/[id]'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const id = uuid.safeParse((await params).id);
  const r = id.success ? await readReceipt(user, id.data) : null;
  if (!r) notFound();
  const { payment: p, bill: b } = r;
  const back = b.refunds.filter((x) => x.payment_id === p.id);
  const line = (k: string, v: string, strong?: boolean) => (
    <div className={`flex justify-between gap-3 ${strong ? 'font-bold' : ''}`}>
      <dt>{k}</dt>
      <dd className="text-end">{v}</dd>
    </div>
  );
  return (
    <main data-theme="light" className="sheet-slip num mx-auto min-h-dvh max-w-[21rem] bg-white px-5 py-6 text-sm text-black">
      <PrintButton />
      <header className="border-b border-black pb-3 text-center">
        <h1 className="text-lg">{b.clinic.name}</h1>
        <p className="whitespace-pre-line">{[b.clinic.address, b.clinic.contact].filter(Boolean).join('\n')}</p>
      </header>
      <dl className="grid gap-1 border-b border-black py-3">
        {line('Receipt', p.receipt_number, true)}
        {line('Bill', b.invoice_number ?? '')}
        {line('Date', showStamp(p.recorded_at))}
        {line('Patient', `${b.full_name}, ${b.patient_number}`)}
        {b.display_name ? line('Doctor', b.display_name) : null}
      </dl>
      <dl className="grid gap-1 border-b border-black py-3">
        {b.items.map((i) => (
          <div key={i.id} className="flex justify-between gap-3">
            <dt>{i.quantity > 1 ? `${i.description} × ${i.quantity}` : i.description}</dt>
            <dd className="whitespace-nowrap">{rupees(i.line_total)}</dd>
          </div>
        ))}
        {b.credits.length ? line('Credit', rupees(-dbCents(b.credited))) : null}
        {line('Bill total', rupees(dbCents(b.invoice_total) - dbCents(b.credited)), true)}
      </dl>
      <dl className="grid gap-1 border-b border-black py-3 text-base">
        {line(`Received, ${METHOD[p.method].toLowerCase()}`, rupees(p.amount), true)}
        {p.external_reference ? line('Reference', p.external_reference) : null}
        {back.map((x) => (
          <div key={x.id} className="flex justify-between gap-3">
            <dt>Given back</dt>
            <dd>{rupees(x.amount)}</dd>
          </div>
        ))}
        {dbCents(b.balance) > 0n ? line('Left to pay', rupees(b.balance)) : null}
      </dl>
      <p className="pt-3 text-center">Received by {b.who(p.recorded_by)}</p>
      {b.clinic.footer ? <p className="pt-2 text-center whitespace-pre-line">{b.clinic.footer}</p> : null}
      {b.clinic.taxInvoice ? <p className="pt-2 text-center text-xs">This receipt is not a tax invoice.</p> : null}
    </main>
  );
}
