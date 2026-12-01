import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { credit, payment, refund } from '@/lib/billing-validation';
import { dbCents, rupees } from '@/lib/money';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database, db } from '../db';
import type { PayMethod } from '../db/clinic-types';
import { UserError } from '../errors';
import { getSettings, methodsOf, noteMoney } from './settings';

const num = (prefix: string, n: string | number) => `${prefix}-${String(n).padStart(6, '0')}`;
const SAME_KEY = 'This was already saved with a different amount. Reload the page.';

/** Holding the bill makes two desks take turns, so it can never be paid twice. */
async function lockIssued(tx: Kysely<Database>, id: string) {
  const b = await tx.selectFrom('invoices').select(['id', 'status', 'invoice_total']).where('id', '=', id).forUpdate().executeTakeFirst();
  if (!b) throw new UserError('This bill could not be found.');
  if (b.status !== 'ISSUED') throw new UserError(b.status === 'DRAFT' ? 'Issue the bill first.' : 'This bill was cancelled.');
  const t = await tx.selectFrom('bill_totals').selectAll().where('invoice_id', '=', id).executeTakeFirstOrThrow();
  return t;
}

const next = async (tx: Kysely<Database>, column: 'receipt_seq' | 'payment_seq' | 'credit_seq' | 'refund_seq') => {
  const row = await tx
    .updateTable('billing_sequences')
    .set({ [column]: sql`${sql.ref(column)} + 1` })
    .returning(column)
    .executeTakeFirstOrThrow();
  return (row as Record<string, string>)[column] ?? '';
};

/** Inside the caller's transaction. */
export async function record(tx: Kysely<Database>, user: ClinicUser, p: z.infer<typeof payment>): Promise<string> {
  const t = await lockIssued(tx, p.id);
  const seen = await tx
    .selectFrom('payments')
    .select(['id', 'amount', 'method'])
    .where('invoice_id', '=', p.id)
    .where('idempotency_key', '=', p.key)
    .executeTakeFirst();
  if (seen) {
    if (seen.amount !== p.amount || seen.method !== p.method) throw new UserError(SAME_KEY);
    return seen.id;
  }
  const s = await getSettings(tx);
  if (!methodsOf(s).includes(p.method)) throw new UserError('This clinic does not take that kind of payment.', 'method');
  if (dbCents(p.amount) > dbCents(t.balance)) {
    throw new UserError(dbCents(t.balance) <= 0n ? 'This bill is already paid.' : `Only ${rupees(t.balance)} is left to pay.`, 'amount');
  }
  const id = randomUUID();
  await tx
    .insertInto('payments')
    .values({
      id,
      payment_reference: num(s.payment_prefix, await next(tx, 'payment_seq')),
      receipt_number: num(s.receipt_prefix, await next(tx, 'receipt_seq')),
      invoice_id: p.id,
      amount: p.amount,
      method: p.method,
      external_reference: p.method === 'CASH' ? null : p.reference,
      idempotency_key: p.key,
      recorded_by: user.userId,
    })
    .execute();
  await noteMoney(tx, user, 'payment.taken', 'payment', id, { invoice: p.id, amount: p.amount, method: p.method });
  return id;
}

export const takePayment = (user: ClinicUser, p: z.infer<typeof payment>) =>
  clinicDb(user.schema)
    .transaction()
    .execute((tx) => record(tx, user, p));

export async function giveBack(user: ClinicUser, r: z.infer<typeof refund>): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const p = await tx.selectFrom('payments').select(['id', 'invoice_id', 'amount']).where('id', '=', r.id).executeTakeFirst();
      if (!p) throw new UserError('This payment could not be found.');
      await lockIssued(tx, p.invoice_id);
      const seen = await tx
        .selectFrom('payment_refunds')
        .select(['id', 'amount'])
        .where('payment_id', '=', r.id)
        .where('idempotency_key', '=', r.key)
        .executeTakeFirst();
      if (seen) {
        if (seen.amount !== r.amount) throw new UserError(SAME_KEY);
        return seen.id;
      }
      const { given } = await tx
        .selectFrom('payment_refunds')
        .select(sql<string>`coalesce(sum(amount), 0)`.as('given'))
        .where('payment_id', '=', r.id)
        .executeTakeFirstOrThrow();
      const left = dbCents(p.amount) - dbCents(given);
      if (dbCents(r.amount) > left)
        throw new UserError(left <= 0n ? 'All of this payment was already given back.' : `At most ${rupees(left)} can be given back.`, 'amount');
      const s = await getSettings(tx);
      const id = randomUUID();
      await tx
        .insertInto('payment_refunds')
        .values({
          id,
          refund_reference: num(`${s.receipt_prefix}-RF`, await next(tx, 'refund_seq')),
          payment_id: r.id,
          amount: r.amount,
          method: r.method,
          reason: r.reason,
          idempotency_key: r.key,
          recorded_by: user.userId,
        })
        .execute();
      await noteMoney(tx, user, 'payment.given_back', 'refund', id, { payment: r.id, amount: r.amount, reason: r.reason });
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'payment.given_back', targetType: 'payment', targetId: r.id }, tx);
      return id;
    });
}

export async function creditBill(user: ClinicUser, c: z.infer<typeof credit>): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const t = await lockIssued(tx, c.id);
      const seen = await tx
        .selectFrom('invoice_credit_notes')
        .select(['id', 'amount'])
        .where('invoice_id', '=', c.id)
        .where('idempotency_key', '=', c.key)
        .executeTakeFirst();
      if (seen) {
        if (seen.amount !== c.amount) throw new UserError(SAME_KEY);
        return seen.id;
      }
      const left = dbCents(t.total) - dbCents(t.credited);
      if (dbCents(c.amount) > left)
        throw new UserError(left <= 0n ? 'The whole bill was already credited.' : `At most ${rupees(left)} can be credited.`, 'amount');
      const s = await getSettings(tx);
      const id = randomUUID();
      await tx
        .insertInto('invoice_credit_notes')
        .values({
          id,
          credit_number: num(s.credit_prefix, await next(tx, 'credit_seq')),
          invoice_id: c.id,
          amount: c.amount,
          reason: c.reason,
          idempotency_key: c.key,
          issued_by: user.userId,
        })
        .execute();
      await noteMoney(tx, user, 'bill.credited', 'credit', id, { invoice: c.id, amount: c.amount, reason: c.reason });
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'bill.credited', targetType: 'invoice', targetId: c.id }, tx);
      return id;
    });
}

export const PAGE = 25;
export type PaymentFilter = { q?: string; from?: string; to?: string; method?: PayMethod; by?: string; page?: number };

export async function listPayments(user: ClinicUser, f: PaymentFilter) {
  const day = sql<string>`(y.recorded_at AT TIME ZONE 'Asia/Colombo')::date`;
  let q = clinicDb(user.schema)
    .selectFrom('payments as y')
    .innerJoin('invoices as i', 'i.id', 'y.invoice_id')
    .innerJoin('patients as p', 'p.id', 'i.patient_id');
  if (f.from) q = q.where(day, '>=', f.from);
  if (f.to) q = q.where(day, '<=', f.to);
  if (f.method) q = q.where('y.method', '=', f.method);
  if (f.by) q = q.where('y.recorded_by', '=', f.by);
  const text = f.q?.trim().toLowerCase();
  if (text) {
    const like = `%${text.replace(/[%_\\]/g, '\\$&')}%`;
    q = q.where((eb) =>
      eb.or(
        ['p.full_name', 'p.patient_number', 'y.receipt_number', 'y.payment_reference', 'i.invoice_number', 'y.external_reference'].map((c) =>
          eb(sql`lower(coalesce(${sql.ref(c)}, ''))`, 'like', like),
        ),
      ),
    );
  }
  const totals = await q.select([sql<number>`count(*)::int`.as('n'), sql<string>`coalesce(sum(y.amount), 0)`.as('taken')]).executeTakeFirstOrThrow();
  const page = Math.max(1, f.page ?? 1);
  const items = await q
    .select((eb) => [
      'y.id',
      'y.receipt_number',
      'y.amount',
      'y.method',
      'y.external_reference',
      'y.recorded_at',
      'y.recorded_by',
      'i.id as invoice_id',
      'i.invoice_number',
      'p.full_name',
      eb.selectFrom('payment_refunds as r').select(sql<string>`coalesce(sum(r.amount), 0)`.as('g')).whereRef('r.payment_id', '=', 'y.id').as('given_back'),
    ])
    .orderBy('y.recorded_at', 'desc')
    .orderBy('y.id')
    .limit(PAGE)
    .offset((page - 1) * PAGE)
    .execute();
  return { items, totals, page };
}

/** Everyone who ever took money here, for the filter. */
export async function takers(user: ClinicUser) {
  const ids = await clinicDb(user.schema).selectFrom('payments').select('recorded_by').distinct().execute();
  if (!ids.length) return [];
  return db()
    .selectFrom('users')
    .select(['id', 'name'])
    .where(
      'id',
      'in',
      ids.map((i) => i.recorded_by),
    )
    .orderBy('name')
    .execute();
}
