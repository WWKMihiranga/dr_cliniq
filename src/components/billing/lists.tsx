import Link from 'next/link';
import { Status } from '@/components/ui/status';
import { METHOD, SETTLEMENT } from '@/lib/labels';
import { dbCents, rupees } from '@/lib/money';
import { showStamp } from '@/lib/time';
import type { PayMethod, Settlement } from '@/server/db/clinic-types';

type BillRow = {
  id: string;
  invoice_number: string | null;
  issued_at: Date | null;
  created_at: Date;
  full_name: string;
  total: string;
  balance: string;
  settlement: Settlement;
};

const look = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[minmax(0,1fr)_8.5rem_8.5rem]';

export function BillList({ rows, names = true }: { rows: BillRow[]; names?: boolean }) {
  return (
    <ul className="panel rows">
      {rows.map((b) => {
        const [tone, text] = SETTLEMENT[b.settlement];
        const left = b.settlement === 'PART' ? `${rupees(b.balance)} left` : null;
        return (
          <li key={b.id}>
            <Link href={`/clinic/bills/${b.id}`} className={look}>
              <span className="min-w-0">
                <span className="block font-semibold">{names ? b.full_name : (b.invoice_number ?? 'Draft')}</span>
                <span className="num block text-sm text-mute">
                  {names && b.invoice_number ? `${b.invoice_number}, ` : ''}
                  <span className="inline-block">{showStamp(b.issued_at ?? b.created_at)}</span>
                </span>
              </span>
              <span className="num text-end font-semibold">{rupees(b.total)}</span>
              <span className="col-span-2 sm:col-span-1">
                <Status tone={tone}>{text}</Status>
                {left ? <span className="num block text-sm text-mute">{left}</span> : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

type PayRow = {
  id: string;
  receipt_number: string;
  amount: string;
  method: PayMethod;
  recorded_at: Date;
  invoice_id: string;
  full_name: string;
  given_back: string | null;
};

export function PaymentList({ rows }: { rows: PayRow[] }) {
  return (
    <ul className="panel rows">
      {rows.map((p) => (
        <li key={p.id}>
          <Link href={`/clinic/bills/${p.invoice_id}`} className={look}>
            <span className="min-w-0">
              <span className="block font-semibold">{p.full_name}</span>
              <span className="num block text-sm text-mute">
                {p.receipt_number}, <span className="inline-block">{showStamp(p.recorded_at)}</span>
              </span>
            </span>
            <span className="num text-end font-semibold">{rupees(p.amount)}</span>
            <span className="col-span-2 text-sm sm:col-span-1">
              {METHOD[p.method]}
              {dbCents(p.given_back ?? '0') > 0n ? <span className="num block text-mute">{rupees(p.given_back ?? '0')} given back</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A few numbers side by side, without boxes inside boxes. */
export function Figures({ items }: { items: { label: string; value: string; sub?: string }[] }) {
  return (
    <dl className="panel mb-section grid grid-cols-2 gap-x-2 gap-y-1 py-2 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="min-w-0 px-4 py-3 sm:px-5">
          <dt className="text-sm text-mute">{i.label}</dt>
          <dd className="num text-lg font-bold break-words lg:text-xl">{i.value.replace('Rs ', 'Rs\u00a0')}</dd>
          {i.sub ? <dd className="text-sm text-mute">{i.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

type Wait = { id: string; patient_id: string; full_name: string; patient_number: string; queue_number: number; display_name: string; draft_id: string | null };

export function WaitList({ rows }: { rows: Wait[] }) {
  return (
    <ul className="panel rows">
      {rows.map((w) => (
        <li key={w.id}>
          <Link
            href={w.draft_id ? `/clinic/cashier/bill?draft=${w.draft_id}` : `/clinic/cashier/bill?booking=${w.id}`}
            className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 px-5 py-3.5 hover:bg-base-200 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]"
          >
            <span className="num text-lg font-bold">{String(w.queue_number).padStart(3, '0')}</span>
            <span className="min-w-0">
              <span className="block font-semibold">{w.full_name}</span>
              <span className="block text-sm text-mute">
                {w.display_name}, {w.patient_number}
              </span>
            </span>
            {w.draft_id ? (
              <span className="col-start-2 sm:col-start-3">
                <Status tone="wait">Saved for later</Status>
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
