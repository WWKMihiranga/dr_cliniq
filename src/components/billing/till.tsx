'use client';
import { Minus, Plus, Printer, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { chargeNow, keepForLater } from '@/app/clinic/billing-actions';
import { SuccessAnimation } from '@/components/ui/success';
import { METHOD, SERVICE_KIND } from '@/lib/labels';
import { cashGuesses, cents, type Line, lineOf, plain, rateFor, rupees, totalsOf } from '@/lib/money';
import type { PayMethod, ServiceKind, TaxKind } from '@/server/db/clinic-types';

type Service = { id: string; name: string; price: string; category: ServiceKind; tax_classification: TaxKind; on_every_visit: boolean };
export type TillItem = { serviceId: string; quantity: number; unitPrice: string; discount: string };
type Props = {
  patient: { id: string; name: string };
  bookingId: string | null;
  draft: { id: string; version: number } | null;
  start: TillItem[];
  services: Service[];
  methods: PayMethod[];
  mayDiscount: boolean;
  /** Only a manager may change a set price. Others see it as text. */
  mayReprice: boolean;
  vat: { taxRegistered: boolean; vatRate: string | null };
  formKey: string;
  children?: React.ReactNode;
};
type Done = { id: string; paymentId: string; number: string; receipt: string; total: string; change: bigint };

/** A price of zero means "ask each time", so the box starts empty and must be filled. */
const ask = (price: string) => (cents(price) === 0n ? '' : price.replace(/\.00$/, ''));

export function Till({ patient, bookingId, draft, start, services, methods, mayDiscount, mayReprice, vat, formKey, children }: Props) {
  const byId = new Map(services.map((s) => [s.id, s]));
  const [items, setItems] = useState(start.filter((i) => byId.has(i.serviceId)));
  const [method, setMethod] = useState<PayMethod>(methods[0] ?? 'CASH');
  const [reference, setReference] = useState('');
  const [given, setGiven] = useState('');
  const [find, setFind] = useState('');
  const [less, setLess] = useState<string[]>(start.filter((i) => cents(i.discount || '0')).map((i) => i.serviceId));
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const [busy, go] = useTransition();

  const lines = items.map((i) => lineOf({ ...i, taxRate: rateFor(vat, byId.get(i.serviceId)?.tax_classification ?? 'EXEMPT') }));
  const ready = lines.filter((l): l is Line => l !== null);
  const t = totalsOf(ready);
  const handed = cents(given);
  const short = method === 'CASH' && given.trim() !== '' && (handed === null || handed < t.total);
  const change = method === 'CASH' && handed !== null && handed > t.total ? handed - t.total : 0n;

  const set = (id: string, patch: Partial<TillItem>) => {
    setProblem('');
    setItems((all) => all.map((i) => (i.serviceId === id ? { ...i, ...patch } : i)));
  };
  const add = (s: Service) => {
    setProblem('');
    setItems((all) => {
      const has = all.find((i) => i.serviceId === s.id);
      if (!has) return [...all, { serviceId: s.id, quantity: 1, unitPrice: ask(s.price), discount: '' }];
      return s.category === 'FEE' ? all : all.map((i) => (i.serviceId === s.id ? { ...i, quantity: Math.min(99, i.quantity + 1) } : i));
    });
  };
  const input = () => ({
    id: draft?.id ?? null,
    version: draft?.version ?? null,
    patientId: patient.id,
    bookingId,
    items: items.map((i) => ({ ...i, discount: i.discount || '0' })),
    expected: plain(t.total),
    key: formKey,
  });
  const check = () => {
    if (!items.length) return 'Add something to the bill.';
    const at = lines.indexOf(null);
    if (at >= 0) return `Check the price of ${byId.get(items[at]?.serviceId ?? '')?.name ?? 'each item'}.`;
    return '';
  };
  const run = (work: () => Promise<string>) => {
    const wrong = check();
    setProblem(wrong);
    if (wrong) return;
    go(async () => {
      try {
        const error = await work();
        if (error) setProblem(error);
      } catch (error) {
        if (error instanceof Error && 'digest' in error) throw error;
        setProblem('No connection. Press the same button again; you will not be charged twice.');
      }
    });
  };
  const pay = () =>
    run(async () => {
      if (short) return 'The cash is less than the total.';
      const r = await chargeNow({ ...input(), method, reference });
      if ('error' in r) return r.error;
      setDone({ ...r, total: plain(t.total), change });
      scrollTo({ top: 0 });
      return '';
    });
  const later = () =>
    run(async () => {
      const r = await keepForLater(input());
      return r && 'error' in r ? r.error : '';
    });

  if (done)
    return (
      <div className="panel mx-auto grid max-w-md justify-items-center gap-2 p-8 text-center">
        <SuccessAnimation />
        <h2 className="num text-2xl">{rupees(done.total)} paid</h2>
        <p className="num text-mute">
          {patient.name}, {done.receipt}
        </p>
        {done.change > 0n ? <p className="num mt-2 text-xl font-bold">Give back {rupees(done.change)}</p> : null}
        <div className="mt-5 grid w-full gap-3">
          <a href={`/print/receipt/${done.paymentId}`} target="_blank" rel="noreferrer" className="btn btn-primary">
            <Printer className="size-4" aria-hidden /> Print receipt
          </a>
          <Link href="/clinic/cashier" className="btn btn-plain">
            Next patient
          </Link>
          <Link href={`/clinic/bills/${done.id}`} className="textlink py-2">
            See the bill
          </Link>
        </div>
      </div>
    );

  const text = find.trim().toLowerCase();
  const offered = services.filter((s) => !text || s.name.toLowerCase().includes(text));
  // A short list needs no headings.
  const kinds: (ServiceKind | null)[] = services.length > 12 ? [...new Set(offered.map((s) => s.category))] : [null];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid min-w-0 gap-6">
        {children}
        <section aria-labelledby="on-bill" data-tour="till-lines">
          <h2 id="on-bill" className="mb-3">
            On this bill
          </h2>
          {items.length ? (
            <ul className="panel rows">
              {items.map((i, n) => {
                const s = byId.get(i.serviceId);
                if (!s) return null;
                const bad = cents(i.unitPrice) === null;
                const line = lines[n];
                return (
                  <li
                    key={i.serviceId}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2.5 ps-5 pe-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
                  >
                    <span className="min-w-0 font-semibold">{s.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${s.name}`}
                      className="grid size-11 cursor-pointer place-items-center rounded-lg hover:bg-base-200 sm:order-2"
                      onClick={() => setItems((all) => all.filter((x) => x.serviceId !== i.serviceId))}
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                    <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-2 sm:order-1 sm:col-span-1 sm:justify-end">
                      {s.category === 'FEE' ? null : (
                        <span className="flex items-center rounded-lg border border-edge bg-base-100">
                          <button
                            type="button"
                            aria-label={`Fewer ${s.name}`}
                            disabled={i.quantity <= 1}
                            className="grid size-11 cursor-pointer place-items-center disabled:opacity-40"
                            onClick={() => set(i.serviceId, { quantity: i.quantity - 1 })}
                          >
                            <Minus className="size-4" aria-hidden />
                          </button>
                          <span className="num min-w-7 text-center font-semibold" role="status" aria-label={`${s.name}, how many`}>
                            {i.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`More ${s.name}`}
                            disabled={i.quantity >= 99}
                            className="grid size-11 cursor-pointer place-items-center disabled:opacity-40"
                            onClick={() => set(i.serviceId, { quantity: i.quantity + 1 })}
                          >
                            <Plus className="size-4" aria-hidden />
                          </button>
                        </span>
                      )}
                      {!mayReprice && cents(s.price) !== 0n ? (
                        <span className="num flex min-h-11 items-center">
                          <span className="sr-only">Price of {s.name}: </span>
                          {rupees(cents(i.unitPrice) ?? 0n)}
                        </span>
                      ) : (
                        <label className="flex items-center gap-2">
                          <span className="text-mute">Rs</span>
                          <input
                            className="input num w-28!"
                            inputMode="decimal"
                            autoComplete="off"
                            aria-label={`Price of ${s.name}`}
                            aria-invalid={Boolean(problem) && bad}
                            placeholder="Price"
                            value={i.unitPrice}
                            onChange={(e) => set(i.serviceId, { unitPrice: e.target.value })}
                          />
                        </label>
                      )}
                      {mayDiscount ? (
                        less.includes(i.serviceId) ? (
                          <label className="flex items-center gap-2">
                            <span className="text-mute">less</span>
                            <input
                              className="input num w-24!"
                              inputMode="decimal"
                              autoComplete="off"
                              aria-label={`Discount on ${s.name}`}
                              value={i.discount}
                              onChange={(e) => set(i.serviceId, { discount: e.target.value })}
                            />
                          </label>
                        ) : (
                          <button type="button" className="textlink min-h-11 cursor-pointer" onClick={() => setLess([...less, i.serviceId])}>
                            Discount<span className="sr-only"> on {s.name}</span>
                          </button>
                        )
                      ) : null}
                    </div>
                    {line && line.total > 0n && (i.quantity > 1 || line.discount > 0n) ? (
                      <span className="num col-span-2 text-sm text-mute sm:order-3 sm:col-span-3">{rupees(line.gross - line.discount)} altogether</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="panel p-6 text-center text-mute">Choose items below.</div>
          )}
        </section>
        <section aria-labelledby="add-items" data-tour="till-services">
          <h2 id="add-items" className="mb-3">
            Add
          </h2>
          {services.length > 12 ? (
            <div className="relative mb-4">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-mute" aria-hidden />
              <input
                type="search"
                aria-label="Find an item"
                placeholder="Find an item"
                className="input ps-11"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
            </div>
          ) : null}
          <div className="grid gap-4">
            {kinds.map((k) => (
              <div key={k ?? 'all'}>
                {k ? <h3 className="mb-2 text-sm text-mute">{SERVICE_KIND[k]}</h3> : null}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {offered
                    .filter((s) => !k || s.category === k)
                    .map((s) => {
                      const on = items.some((i) => i.serviceId === s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={on}
                          className={`min-h-16 cursor-pointer rounded-lg border bg-base-100 px-3.5 py-2 text-start hover:border-base-content ${on ? 'border-base-content shadow-[inset_0_0_0_1px_var(--color-base-content)]' : 'border-edge'}`}
                          onClick={() => add(s)}
                        >
                          <span className="block leading-tight font-semibold">{s.name}</span>
                          <span className="num text-sm text-mute">{cents(s.price) === 0n ? 'Enter price' : rupees(s.price)}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
            {offered.length ? null : <p className="text-mute">Nothing matches.</p>}
          </div>
        </section>
      </div>
      <section aria-label="Payment" data-tour="till-pay" className="panel grid gap-5 p-pad lg:sticky lg:top-20">
        <dl className="grid gap-1.5">
          {t.discount > 0n || t.tax > 0n ? (
            <div className="num flex justify-between text-mute">
              <dt>Items</dt>
              <dd>{rupees(t.subtotal)}</dd>
            </div>
          ) : null}
          {t.discount > 0n ? (
            <div className="num flex justify-between text-mute">
              <dt>Discount</dt>
              <dd>{rupees(-t.discount)}</dd>
            </div>
          ) : null}
          {t.tax > 0n ? (
            <div className="num flex justify-between text-mute">
              <dt>VAT</dt>
              <dd>{rupees(t.tax)}</dd>
            </div>
          ) : null}
          <div className="num flex items-baseline justify-between gap-3">
            <dt className="font-semibold">Total</dt>
            <dd className="text-2xl font-bold" data-testid="total">
              {rupees(t.total)}
            </dd>
          </div>
        </dl>
        <fieldset>
          <legend className="mb-1.5 font-semibold">How do they pay?</legend>
          <div className="grid gap-2.5">
            {methods.map((m) => (
              <label
                key={m}
                className="flex min-h-[2.875rem] cursor-pointer items-center justify-center rounded-lg border border-edge px-2 has-checked:border-2 has-checked:border-base-content has-checked:font-bold has-focus-visible:outline-3 has-focus-visible:outline-accent"
              >
                <input type="radio" name="method" className="sr-only" checked={method === m} onChange={() => setMethod(m)} />
                {METHOD[m]}
              </label>
            ))}
          </div>
        </fieldset>
        {method === 'CASH' ? (
          <div>
            <label htmlFor="given" className="mb-1.5 block font-semibold">
              Cash they gave
            </label>
            <input
              id="given"
              className="input num"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Exact amount"
              value={given}
              aria-invalid={short}
              onChange={(e) => setGiven(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {cashGuesses(t.total)
                .slice(1)
                .map((g) => (
                  <button
                    key={String(g)}
                    type="button"
                    className="num min-h-11 cursor-pointer rounded-lg border border-edge px-3 hover:border-base-content"
                    onClick={() => setGiven(plain(g).replace(/\.00$/, ''))}
                  >
                    {rupees(g).replace(/\.00$/, '')}
                  </button>
                ))}
            </div>
            {change > 0n ? <p className="num mt-3 text-lg font-bold">Give back {rupees(change)}</p> : null}
            {short ? <p className="mt-2 text-sm font-semibold text-error">This is less than the total.</p> : null}
          </div>
        ) : (
          <div>
            <label htmlFor="reference" className="mb-1.5 block font-semibold">
              Slip or reference number (if any)
            </label>
            <input id="reference" className="input" autoComplete="off" maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        )}
        {problem ? (
          <p role="alert" className="border-s-4 border-error ps-3">
            {problem}
          </p>
        ) : null}
        <div className="grid gap-3">
          <button type="button" className="btn btn-primary num" disabled={busy} onClick={pay}>
            {busy ? <span className="loading loading-spinner loading-sm" aria-hidden /> : null}
            {t.total > 0n ? `Take ${rupees(t.total)}` : 'Take payment'}
          </button>
          <button type="button" className="btn btn-plain" disabled={busy} onClick={later}>
            Save for later
          </button>
        </div>
      </section>
    </div>
  );
}
