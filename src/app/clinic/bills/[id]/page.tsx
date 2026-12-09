import { Printer } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelBill, deleteDraft, issueBill } from '@/app/clinic/billing-actions';
import { CreditForm, PayForm, RefundForm } from '@/components/billing/bill-forms';
import { Confirm } from '@/components/ui/confirm';
import { Facts, PageHead } from '@/components/ui/page';
import { Status } from '@/components/ui/status';
import { METHOD, SETTLEMENT } from '@/lib/labels';
import { dbCents, plain, rupees } from '@/lib/money';
import { showDay, showStamp } from '@/lib/time';
import { uuid } from '@/lib/validation';
import { requireClinic } from '@/server/auth/session';
import { readBill } from '@/server/billing/bills';
import { methodsOf } from '@/server/billing/settings';

export const metadata: Metadata = { title: 'Bill' };

export default async function Page({ params }: PageProps<'/clinic/bills/[id]'>) {
  const user = await requireClinic('MANAGER', 'CASHIER');
  const id = uuid.safeParse((await params).id);
  const b = id.success ? await readBill(user, id.data) : null;
  if (!b) notFound();
  const boss = user.role === 'MANAGER';
  const [tone, text] = SETTLEMENT[b.settlement];
  const issued = b.status === 'ISSUED';
  const left = dbCents(b.balance);
  const creditLeft = dbCents(b.invoice_total) - dbCents(b.credited);
  const touched = dbCents(b.paid) > 0n || dbCents(b.credited) > 0n;
  return (
    <>
      <PageHead
        title={b.invoice_number ?? 'Draft bill'}
        sub={
          <>
            <Link href={`/clinic/patients/${b.patient_id}`} className="textlink">
              {b.full_name}
            </Link>
            , {b.patient_number}
          </>
        }
        back={{ href: '/clinic/bills', label: 'Bills' }}
      >
        {b.status === 'DRAFT' ? (
          <Link href={`/clinic/cashier/bill?draft=${b.id}`} className="btn btn-primary">
            Open at cashier
          </Link>
        ) : (
          <a href={`/print/bill/${b.id}`} target="_blank" rel="noreferrer" className="btn btn-plain">
            <Printer className="size-4" aria-hidden /> Print bill
          </a>
        )}
        {issued && left > 0n ? <PayForm id={b.id} left={plain(left)} methods={methodsOf(b.settings)} /> : null}
      </PageHead>
      <p className="mb-6">
        <Status tone={tone}>{text}</Status>
      </p>
      {b.settlement === 'EXCESS' ? (
        <p className="mb-6 border-s-4 border-error ps-3">{rupees(-left)} more was paid than the bill comes to now. Give it back to the patient.</p>
      ) : null}
      {b.status === 'VOIDED' ? (
        <p className="mb-6 border-s-4 border-error ps-3">
          Cancelled by {b.who(b.voided_by)}
          {b.voided_at ? `, ${showStamp(b.voided_at)}` : ''}: {b.void_reason}
        </p>
      ) : null}
      <section className="panel mb-section" aria-label="Items">
        <ul className="rows">
          {b.items.map((i) => (
            <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-5 py-3.5">
              <span className="font-semibold">{i.description}</span>
              <span className="num text-end">{rupees(i.line_total)}</span>
              <span className="num col-span-2 text-sm text-mute">
                {[
                  i.quantity > 1 ? `${i.quantity} at ${rupees(i.unit_price)}` : null,
                  dbCents(i.discount) > 0n ? `${rupees(i.discount)} discount` : null,
                  dbCents(i.tax_amount) > 0n ? `${rupees(i.tax_amount)} VAT` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </li>
          ))}
        </ul>
        <dl className="num grid gap-1 border-t border-base-300 px-5 py-4">
          {(
            [
              ['Discount', dbCents(b.discount_total) > 0n ? rupees(-dbCents(b.discount_total)) : null],
              ['VAT', dbCents(b.tax_total) > 0n ? rupees(b.tax_total) : null],
              ['Total', rupees(b.invoice_total)],
              ['Reduced', dbCents(b.credited) > 0n ? rupees(-dbCents(b.credited)) : null],
              ['Paid', dbCents(b.paid) > 0n ? rupees(b.paid) : null],
              ['Given back', dbCents(b.refunded) > 0n ? rupees(-dbCents(b.refunded)) : null],
              ['Left to pay', issued && left > 0n ? rupees(left) : null],
            ] as const
          ).map(([k, v]) =>
            v ? (
              <div key={k} className={`flex justify-between gap-4 ${k === 'Total' || k === 'Left to pay' ? 'font-bold' : 'text-mute'}`}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ) : null,
          )}
        </dl>
      </section>
      {b.payments.length ? (
        <section className="mb-section">
          <h2 className="mb-3">Payments</h2>
          <ul className="panel rows">
            {b.payments.map((p) => {
              const back = b.refunds.filter((r) => r.payment_id === p.id);
              const can = dbCents(p.amount) - back.reduce((n, r) => n + dbCents(r.amount), 0n);
              return (
                <li key={p.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                    <div className="min-w-0">
                      <p className="num font-semibold">
                        {rupees(p.amount)}, {METHOD[p.method].toLowerCase()}
                      </p>
                      <p className="num text-sm text-mute">
                        {[p.receipt_number, showStamp(p.recorded_at), b.who(p.recorded_by), p.external_reference].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <a href={`/print/receipt/${p.id}`} target="_blank" rel="noreferrer" className="btn btn-plain">
                        Receipt
                      </a>
                      {boss && can > 0n ? (
                        <RefundForm id={p.id} left={plain(b.settlement === 'EXCESS' && -left < can ? -left : can)} method={p.method} />
                      ) : null}
                    </div>
                  </div>
                  {back.map((r) => (
                    <p key={r.id} className="num mt-2 border-s-4 border-base-300 ps-3 text-sm">
                      {rupees(r.amount)} given back, {METHOD[r.method].toLowerCase()}. {r.reason}
                      <span className="block text-mute">
                        {r.refund_reference}, {showStamp(r.recorded_at)}, {b.who(r.recorded_by)}
                      </span>
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {b.credits.length ? (
        <section className="mb-section">
          <h2 className="mb-3">Credit notes</h2>
          <ul className="panel rows">
            {b.credits.map((c) => (
              <li key={c.id} className="num px-5 py-3.5">
                <span className="font-semibold">{rupees(c.amount)}</span>. {c.reason}
                <span className="block text-sm text-mute">
                  {c.credit_number}, {showStamp(c.issued_at)}, {b.who(c.issued_by)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Facts
        items={[
          ['Visit', b.display_name && b.local_date ? `${b.display_name}, ${showDay(b.local_date)}, number ${b.queue_number}` : null],
          ['Made by', `${b.who(b.created_by)}, ${showStamp(b.created_at)}`],
          ['Issued by', b.issued_at ? `${b.who(b.issued_by)}, ${showStamp(b.issued_at)}` : null],
        ]}
      />
      <div className="mt-6 flex flex-wrap gap-3">
        {b.status === 'DRAFT' ? (
          <>
            <Confirm
              trigger="Issue without payment"
              title="Issue this bill?"
              body="It gets a number and can no longer be changed. Payment can be taken later."
              confirm="Issue"
              hidden={{ id: b.id }}
              action={issueBill}
            />
            <Confirm
              trigger="Delete draft"
              title="Delete this draft?"
              body="It has no number yet, so nothing else changes."
              confirm="Delete"
              danger
              hidden={{ id: b.id }}
              action={deleteDraft}
            />
          </>
        ) : null}
        {boss && issued && creditLeft > 0n ? <CreditForm id={b.id} left={plain(creditLeft)} /> : null}
        {boss && issued && !touched ? (
          <Confirm
            trigger="Cancel bill"
            title={`Cancel ${b.invoice_number}?`}
            body="The number is kept and marked as cancelled. The visit can be billed again."
            reason="Why?"
            confirm="Cancel bill"
            danger
            hidden={{ id: b.id }}
            action={cancelBill}
          />
        ) : null}
      </div>
    </>
  );
}
