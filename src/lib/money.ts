/** Exact rupees and cents. Whole numbers of cents only, never fractions of a computer number. */
const MONEY = /^\d{1,9}(\.\d{1,2})?$/;

/** "1,500.5" to 150050 cents, or null when it is not money. */
export function cents(value: string): bigint | null {
  const v = value.replace(/[,\s]/g, '').replace(/^(rs\.?|lkr)/i, '');
  if (!MONEY.test(v)) return null;
  const [whole = '0', frac = ''] = v.split('.');
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
}

/** For amounts the database already checked, which may be negative. */
export function dbCents(value: string): bigint {
  const negative = value.startsWith('-');
  const [whole = '0', frac = ''] = (negative ? value.slice(1) : value).split('.');
  const c = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0').slice(0, 2));
  return negative ? -c : c;
}

export function plain(c: bigint): string {
  const abs = c < 0n ? -c : c;
  return `${c < 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

/** "Rs 1,500.00" */
export function rupees(value: bigint | string): string {
  const c = typeof value === 'string' ? dbCents(value) : value;
  const abs = c < 0n ? -c : c;
  return `${c < 0n ? '−' : ''}Rs ${(abs / 100n).toLocaleString('en')}.${String(abs % 100n).padStart(2, '0')}`;
}

/** Hundredths of a percent: "18" to 1800. */
const basis = (rate: string) => dbCents(rate);

export type LineInput = { quantity: number; unitPrice: string; discount: string; taxRate: string | null };
export type Line = { gross: bigint; discount: bigint; tax: bigint; total: bigint };

/** Null when the line is not complete yet. Tax is added after the discount and rounded half up. */
export function lineOf(i: LineInput): Line | null {
  const unit = cents(i.unitPrice);
  const discount = cents(i.discount || '0');
  if (unit === null || discount === null || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 99) return null;
  const gross = unit * BigInt(i.quantity);
  if (discount > gross) return null;
  const net = gross - discount;
  const tax = i.taxRate ? (net * basis(i.taxRate) + 5_000n) / 10_000n : 0n;
  return { gross, discount, tax, total: net + tax };
}

export function totalsOf(lines: Line[]) {
  const t = { subtotal: 0n, discount: 0n, tax: 0n, total: 0n };
  for (const l of lines) {
    t.subtotal += l.gross;
    t.discount += l.discount;
    t.tax += l.tax;
    t.total += l.total;
  }
  return t;
}

export const sum = (values: string[]) => plain(values.reduce((a, v) => a + dbCents(v), 0n));

/** VAT applies only for a registered clinic, a set rate and a taxable service. */
export const rateFor = (s: { taxRegistered: boolean; vatRate: string | null }, kind: string) =>
  s.taxRegistered && s.vatRate && kind === 'TAXABLE' ? s.vatRate : null;

/** Notes a patient is likely to hand over, above the total. */
export function cashGuesses(total: bigint): bigint[] {
  if (total <= 0n) return [];
  const up = (step: bigint) => ((total + step - 1n) / step) * step;
  return [...new Set([total, up(10_000n), up(50_000n), up(100_000n), up(500_000n)])].slice(0, 4);
}
