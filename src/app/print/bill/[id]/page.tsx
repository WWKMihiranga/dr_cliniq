import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/print-button';
import { METHOD } from '@/lib/labels';
import { dbCents, rupees } from '@/lib/money';
import { showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { readBill } from '@/server/billing/bills';

export const metadata: Metadata = { title: 'Bill', robots: { index: false } };

export default async function Page({ params }: PageProps<'/print/bill/[id]'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const id = uuid.safeParse((await params).id);
  const b = id.success ? await readBill(user, id.data) : null;
  if (!b) notFound();
  const tax = b.status !== 'DRAFT' && b.clinic.taxInvoice;
  const mark = b.status === 'DRAFT' ? 'DRAFT' : b.status === 'VOIDED' ? 'CANCELLED' : null;
  const discounts = dbCents(b.discount_total) > 0n;
  const vat = dbCents(b.tax_total) > 0n;
  return (
    <main data-theme="light" className="sheet-a4 mx-auto min-h-dvh max-w-3xl bg-white px-5 py-8 text-black sm:px-10">
      <PrintButton />
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-b-2 border-black pb-4">
        <div>
          <h1 className="text-2xl">{b.clinic.name}</h1>
          <p className="whitespace-pre-line">{[b.clinic.address, b.clinic.contact].filter(Boolean).join('\n')}</p>
          {b.clinic.taxNo ? <p>VAT Reg. No. {b.clinic.taxNo}</p> : null}
        </div>
        <div className="sm:text-end">
          <p className="text-lg font-bold">{tax ? 'TAX INVOICE' : 'INVOICE'}</p>
          <p className="num">{b.invoice_number ?? 'No number yet'}</p>
        </div>
      </header>
      {mark ? <p className="mt-4 border-4 border-black p-2 text-center text-3xl font-bold tracking-widest">{mark}</p> : null}
      <dl className="mt-5 grid gap-x-8 gap-y-1 sm:grid-cols-2">
        <div>
          <dt className="sr-only">Patient</dt>
          <dd className="text-lg font-bold">{b.full_name}</dd>
          <dd>{b.patient_number}</dd>
        </div>
        <div className="sm:text-end">
          <dt className="sr-only">Date</dt>
          <dd>{showStamp(b.issued_at ?? b.created_at)}</dd>
          {b.display_name ? <dd>{b.display_name}</dd> : null}
        </div>
      </dl>
      <table className="num mt-6 w-full border-collapse">
        <thead>
          <tr className="border-b border-black">
            <th className="py-2 pe-3 text-start font-semibold">Item</th>
            <th className="py-2 pe-3 text-end font-semibold">Qty</th>
            <th className="py-2 pe-3 text-end font-semibold max-sm:hidden">Price</th>
            {discounts ? <th className="py-2 pe-3 text-end font-semibold max-sm:hidden">Discount</th> : null}
            {vat ? <th className="py-2 pe-3 text-end font-semibold max-sm:hidden">VAT</th> : null}
            <th className="py-2 text-end font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {b.items.map((i) => (
            <tr key={i.id} className="border-b border-neutral-400 align-top">
              <td className="py-2 pe-3">{i.description}</td>
              <td className="py-2 pe-3 text-end">{i.quantity}</td>
              <td className="py-2 pe-3 text-end max-sm:hidden">{rupees(i.unit_price)}</td>
              {discounts ? <td className="py-2 pe-3 text-end max-sm:hidden">{rupees(i.discount)}</td> : null}
              {vat ? <td className="py-2 pe-3 text-end max-sm:hidden">{i.tax_rate ? `${rupees(i.tax_amount)} (${Number(i.tax_rate)}%)` : ''}</td> : null}
              <td className="py-2 text-end">{rupees(i.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="num mt-4 ms-auto grid max-w-xs gap-1">
        {(
          [
            ['Subtotal', discounts || vat ? rupees(b.subtotal) : null],
            ['Discount', discounts ? rupees(-dbCents(b.discount_total)) : null],
            ['VAT', vat ? rupees(b.tax_total) : null],
            ['Total', rupees(b.invoice_total)],
            ...b.credits.map((c): [string, string] => [`Credit note ${c.credit_number}`, rupees(-dbCents(c.amount))]),
            ...b.payments.map((p): [string, string] => [`${METHOD[p.method]}, ${p.receipt_number}`, rupees(-dbCents(p.amount))]),
            ...b.refunds.map((r): [string, string] => [`Given back, ${r.refund_reference}`, rupees(r.amount)]),
            ['Left to pay', b.status === 'ISSUED' ? rupees(b.balance) : null],
          ] as [string, string | null][]
        ).map(([k, v]) =>
          v ? (
            <div key={k} className={`flex justify-between gap-4 ${k === 'Total' || k === 'Left to pay' ? 'border-t border-black pt-1 font-bold' : ''}`}>
              <dt>{k}</dt>
              <dd className="whitespace-nowrap">{v}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {b.clinic.footer ? <p className="mt-10 text-center whitespace-pre-line">{b.clinic.footer}</p> : null}
    </main>
  );
}
