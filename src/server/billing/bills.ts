import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { Bill, charge } from '@/lib/billing-validation';
import { dbCents, type Line, lineOf, plain, rateFor, totalsOf } from '@/lib/money';
import { addDays, today } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database, db, sinceDay, tables, untilDay } from '../db';
import type { BillSnapshot, Settlement } from '../db/clinic-types';
import { UserError } from '../errors';
import { record } from './payments';
import { getSettings, mayDiscount, noteMoney, type Settings } from './settings';

export const PAGE = 25;
const CHANGED = 'The prices changed while you were working. Reload the page to see the new total.';
const num = (prefix: string, n: string | number) => `${prefix}-${String(n).padStart(6, '0')}`;

/** Prices come from the list, and a cashier may not go under them unless the manager allows discounts. */
async function priced(tx: Kysely<Database>, user: ClinicUser, s: Settings, items: Bill['items']) {
  const found = await tx
    .selectFrom('billing_services')
    .selectAll()
    .where(
      'id',
      'in',
      items.map((i) => i.serviceId),
    )
    .execute();
  const byId = new Map(found.map((f) => [f.id, f]));
  const free = mayDiscount(user, s);
  const rows = items.map((i, n) => {
    const sv = byId.get(i.serviceId);
    if (!sv?.active) throw new UserError('One of the items is no longer offered. Remove it and try again.');
    if (!free && (dbCents(i.discount) > 0n || dbCents(i.unitPrice) < dbCents(sv.price)))
      throw new UserError(`Only a manager can charge less than the price of ${sv.name}.`);
    // A set price is the price. Only "asked each time" items (price 0) take whatever is typed.
    if (user.role !== 'MANAGER' && dbCents(sv.price) > 0n && dbCents(i.unitPrice) > dbCents(sv.price))
      throw new UserError(`Only a manager can charge more than the price of ${sv.name}.`);
    const taxRate = rateFor({ taxRegistered: s.tax_registered, vatRate: s.vat_rate }, sv.tax_classification);
    const line = lineOf({ ...i, taxRate });
    if (!line) throw new UserError(`The discount on ${sv.name} is more than its price.`);
    return { sv, i, line, taxRate, position: n + 1 };
  });
  return { rows, totals: totalsOf(rows.map((r): Line => r.line)) };
}

async function checkWho(tx: Kysely<Database>, input: Bill) {
  const p = await tx.selectFrom('patients').select('status').where('id', '=', input.patientId).forShare().executeTakeFirst();
  if (!p) throw new UserError('This patient could not be found.');
  if (p.status !== 'ACTIVE') throw new UserError('This patient’s record is closed.');
  if (!input.bookingId) return;
  const a = await tx.selectFrom('appointments').select(['patient_id', 'status']).where('id', '=', input.bookingId).forShare().executeTakeFirst();
  if (!a || a.patient_id !== input.patientId) throw new UserError('This booking belongs to another patient.');
  if (a.status !== 'CONFIRMED') throw new UserError('This booking was cancelled or moved.');
}

const hashOf = (input: Bill, extra: unknown) =>
  createHash('sha256')
    .update(JSON.stringify([input.patientId, input.bookingId, input.items, extra]))
    .digest('hex');

async function lockBill(tx: Kysely<Database>, id: string) {
  const b = await tx.selectFrom('invoices').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  if (!b) throw new UserError('This bill could not be found.');
  return b;
}

async function write(tx: Kysely<Database>, user: ClinicUser, input: Bill, hash: string): Promise<string> {
  const s = await getSettings(tx);
  await checkWho(tx, input);
  const { rows, totals } = await priced(tx, user, s, input.items);
  if (totals.total !== dbCents(input.expected)) throw new UserError(CHANGED);
  const money = { subtotal: plain(totals.subtotal), discount_total: plain(totals.discount), tax_total: plain(totals.tax), invoice_total: plain(totals.total) };
  let id = input.id;
  if (id) {
    const b = await lockBill(tx, id);
    if (b.status !== 'DRAFT') throw new UserError('This bill is already issued and cannot be changed.');
    if (b.version !== input.version) throw new UserError('Someone else changed this bill. Reload the page to see the newest.');
    await tx
      .updateTable('invoices')
      .set({ ...money, patient_id: input.patientId, appointment_id: input.bookingId, updated_at: new Date(), version: sql`version + 1` })
      .where('id', '=', id)
      .execute();
    await tx.deleteFrom('invoice_items').where('invoice_id', '=', id).execute();
  } else {
    id = randomUUID();
    await tx
      .insertInto('invoices')
      .values({
        id,
        ...money,
        patient_id: input.patientId,
        appointment_id: input.bookingId,
        created_by: user.userId,
        request_key: input.key,
        request_hash: hash,
      })
      .execute();
  }
  await tx
    .insertInto('invoice_items')
    .values(
      rows.map((r) => ({
        id: randomUUID(),
        invoice_id: id,
        service_id: r.sv.id,
        description: r.sv.name,
        quantity: r.i.quantity,
        unit_price: r.i.unitPrice,
        discount: r.i.discount,
        tax_classification: r.sv.tax_classification,
        tax_rate: r.taxRate,
        tax_amount: plain(r.line.tax),
        line_total: plain(r.line.total),
        position: r.position,
      })),
    )
    .execute();
  await noteMoney(tx, user, input.id ? 'bill.draft_changed' : 'bill.drafted', 'invoice', id, { total: money.invoice_total });
  return id;
}

async function issue(tx: Kysely<Database>, user: ClinicUser, id: string) {
  const s = await getSettings(tx);
  const b = await tx.selectFrom('invoices').select(['invoice_total', 'status']).where('id', '=', id).executeTakeFirstOrThrow();
  if (b.status !== 'DRAFT') throw new UserError('This bill is already issued.');
  if (dbCents(b.invoice_total) <= 0n) throw new UserError('There is nothing to charge on this bill.');
  const lines = await tx.selectFrom('invoice_items').select(['tax_classification', 'tax_rate']).where('invoice_id', '=', id).execute();
  const now = { taxRegistered: s.tax_registered, vatRate: s.vat_rate };
  if (lines.some((l) => dbCents(l.tax_rate ?? '0') !== dbCents(rateFor(now, l.tax_classification) ?? '0')))
    throw new UserError('The VAT settings changed after this bill was saved. Open it, check the total and save it again.');
  const { invoice_seq } = await tx
    .updateTable('billing_sequences')
    .set({ invoice_seq: sql`invoice_seq + 1` })
    .returning('invoice_seq')
    .executeTakeFirstOrThrow();
  const snapshot: BillSnapshot = {
    name: s.display_name || user.clinicName,
    address: s.address,
    contact: s.contact,
    footer: s.receipt_footer,
    taxNo: s.tax_registered ? s.tax_registration_no : null,
    taxInvoice: s.document_mode === 'VAT_TAX_INVOICE',
  };
  await tx
    .updateTable('invoices')
    .set({
      status: 'ISSUED',
      invoice_number: num(s.invoice_prefix, invoice_seq),
      issued_at: new Date(),
      issued_by: user.userId,
      clinic_snapshot: JSON.stringify(snapshot),
      updated_at: new Date(),
      version: sql`version + 1`,
    })
    .where('id', '=', id)
    .execute();
  await noteMoney(tx, user, 'bill.issued', 'invoice', id, { total: b.invoice_total });
}

/** One bill per press, even when the button is pressed twice or the connection drops. */
async function once(tx: Kysely<Database>, input: Bill, hash: string): Promise<string | null> {
  await sql`SELECT pg_advisory_xact_lock(hashtext(${input.key}))`.execute(tx);
  const seen = await tx.selectFrom('invoices').select(['id', 'request_hash']).where('request_key', '=', input.key).executeTakeFirst();
  if (!seen || input.id) return null;
  if (seen.request_hash !== hash) throw new UserError('An earlier version of this bill was already saved. Look in Bills before charging again.');
  return seen.id;
}

const oneOpen = (error: unknown) => {
  const e = error as { code?: string; constraint?: string };
  if (e.code === '23505' && e.constraint === 'invoices_one_open_per_appointment') throw new UserError('This visit already has a bill. Look in Bills.');
  throw error;
};

export async function saveDraft(user: ClinicUser, input: Bill): Promise<string> {
  const hash = hashOf(input, 'draft');
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => (await once(tx, input, hash)) ?? write(tx, user, input, hash))
    .catch(oneOpen);
}

/** Makes the bill, gives it a number and takes the money. All of it happens, or none. */
export async function chargeBill(user: ClinicUser, input: z.infer<typeof charge>): Promise<{ id: string; paymentId: string }> {
  const hash = hashOf(input, input.method);
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const before = await once(tx, input, hash);
      if (before || input.id) {
        const done = await tx
          .selectFrom('payments')
          .select(['id', 'amount', 'invoice_id'])
          .where('invoice_id', '=', before ?? input.id ?? '')
          .where('idempotency_key', '=', input.key)
          .executeTakeFirst();
        if (done) return { id: done.invoice_id, paymentId: done.id };
      }
      const id = await write(tx, user, input, hash);
      await issue(tx, user, id);
      const paymentId = await record(tx, user, { id, amount: input.expected, method: input.method, reference: input.reference, key: input.key });
      return { id, paymentId };
    })
    .catch(oneOpen);
}

/** For a bill to be paid later, such as by a company. */
export async function issueDraft(user: ClinicUser, id: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await lockBill(tx, id);
      await issue(tx, user, id);
    });
}

export async function dropDraft(user: ClinicUser, id: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const b = await lockBill(tx, id);
      if (b.status !== 'DRAFT') throw new UserError('This bill is already issued. It can only be cancelled.');
      await tx.deleteFrom('invoices').where('id', '=', id).execute();
      await noteMoney(tx, user, 'bill.draft_deleted', 'invoice', id, { total: b.invoice_total });
    });
}

export async function voidBill(user: ClinicUser, id: string, reason: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const b = await lockBill(tx, id);
      if (b.status !== 'ISSUED') throw new UserError('Only an issued bill can be cancelled.');
      const t = await tx.selectFrom('bill_totals').select(['paid', 'credited']).where('invoice_id', '=', id).executeTakeFirstOrThrow();
      if (dbCents(t.paid) > 0n || dbCents(t.credited) > 0n)
        throw new UserError('Money was already taken or credited on this bill. Give it back or credit it instead.');
      await tx
        .updateTable('invoices')
        .set({ status: 'VOIDED', voided_at: new Date(), voided_by: user.userId, void_reason: reason, updated_at: new Date(), version: sql`version + 1` })
        .where('id', '=', id)
        .execute();
      await noteMoney(tx, user, 'bill.cancelled', 'invoice', id, { reason });
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'bill.cancelled', targetType: 'invoice', targetId: id, metadata: { reason } }, tx);
    });
}

// ---- reading ----

export async function names(ids: (string | null | undefined)[]) {
  const list = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!list.length) return new Map<string, string>();
  const rows = await db().selectFrom('users').select(['id', 'name']).where('id', 'in', list).execute();
  return new Map(rows.map((r) => [r.id, r.name]));
}

export async function readBill(user: ClinicUser, id: string) {
  const c = clinicDb(user.schema);
  const b = await c
    .selectFrom('invoices as i')
    .innerJoin('patients as p', 'p.id', 'i.patient_id')
    .innerJoin('bill_totals as t', 't.invoice_id', 'i.id')
    .leftJoin('appointments as a', 'a.id', 'i.appointment_id')
    .leftJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .leftJoin('doctors as d', 'd.id', 's.doctor_id')
    .selectAll('i')
    .select([
      'p.full_name',
      'p.patient_number',
      'p.status as patient_status',
      't.paid',
      't.refunded',
      't.credited',
      't.balance',
      't.settlement',
      'a.booking_reference',
      'a.queue_number',
      's.local_date',
      'd.display_name',
    ])
    .where('i.id', '=', id)
    .executeTakeFirst();
  if (!b) return null;
  const [items, payments, refunds, credits, settings] = await Promise.all([
    c.selectFrom('invoice_items').selectAll().where('invoice_id', '=', id).orderBy('position').execute(),
    c.selectFrom('payments').selectAll().where('invoice_id', '=', id).orderBy('recorded_at').execute(),
    c
      .selectFrom('payment_refunds as r')
      .innerJoin('payments as y', 'y.id', 'r.payment_id')
      .selectAll('r')
      .where('y.invoice_id', '=', id)
      .orderBy('r.recorded_at')
      .execute(),
    c.selectFrom('invoice_credit_notes').selectAll().where('invoice_id', '=', id).orderBy('issued_at').execute(),
    getSettings(c),
  ]);
  const who = await names([
    b.created_by,
    b.issued_by,
    b.voided_by,
    ...payments.map((x) => x.recorded_by),
    ...refunds.map((x) => x.recorded_by),
    ...credits.map((x) => x.issued_by),
  ]);
  const snap: BillSnapshot =
    b.status === 'DRAFT'
      ? { name: settings.display_name || user.clinicName, address: settings.address, contact: settings.contact, footer: settings.receipt_footer }
      : b.clinic_snapshot;
  return { ...b, items, payments, refunds, credits, settings, clinic: snap, who: (x: string | null) => who.get(x ?? '') ?? 'Someone' };
}
export type FullBill = NonNullable<Awaited<ReturnType<typeof readBill>>>;

export async function readReceipt(user: ClinicUser, paymentId: string) {
  const p = await clinicDb(user.schema).selectFrom('payments').selectAll().where('id', '=', paymentId).executeTakeFirst();
  const bill = p ? await readBill(user, p.invoice_id) : null;
  return p && bill ? { payment: p, bill } : null;
}

const like = (q: string) => `%${q.replace(/[%_\\]/g, '\\$&')}%`;
export type BillFilter = { q?: string; from?: string; to?: string; state?: Settlement | 'OPEN'; patientId?: string; page?: number };

export async function listBills(user: ClinicUser, f: BillFilter) {
  const when = sql`COALESCE(i.issued_at, i.created_at)`;
  let q = clinicDb(user.schema)
    .selectFrom('invoices as i')
    .innerJoin('patients as p', 'p.id', 'i.patient_id')
    .innerJoin('bill_totals as t', 't.invoice_id', 'i.id');
  if (f.patientId) q = q.where('i.patient_id', '=', f.patientId);
  if (f.from) q = q.where(sinceDay(when, f.from));
  if (f.to) q = q.where(untilDay(when, f.to));
  if (f.state === 'OPEN') q = q.where('t.settlement', 'in', ['UNPAID', 'PART']);
  else if (f.state) q = q.where('t.settlement', '=', f.state);
  const text = f.q?.trim().toLowerCase();
  if (text)
    q = q.where((eb) =>
      eb.or([
        eb(sql`lower(p.full_name)`, 'like', like(text)),
        eb(sql`lower(p.patient_number)`, 'like', like(text)),
        eb(sql`lower(coalesce(i.invoice_number, ''))`, 'like', like(text)),
      ]),
    );
  const totals = await q
    .select([
      sql<number>`count(*)::int`.as('n'),
      sql<string>`coalesce(sum(t.total) filter (where t.status = 'ISSUED'), 0)`.as('billed'),
      sql<string>`coalesce(sum(greatest(t.balance, 0)) filter (where t.status = 'ISSUED'), 0)`.as('owed'),
    ])
    .executeTakeFirstOrThrow();
  const page = Math.max(1, f.page ?? 1);
  const items = await q
    .select(['i.id', 'i.invoice_number', 'i.issued_at', 'i.created_at', 'p.full_name', 'p.patient_number', 't.total', 't.balance', 't.settlement'])
    .orderBy(sql`COALESCE(i.issued_at, i.created_at)`, 'desc')
    .orderBy('i.id')
    .limit(PAGE)
    .offset((page - 1) * PAGE)
    .execute();
  return { items, totals, page };
}
export type BillRow = Awaited<ReturnType<typeof listBills>>['items'][number];

/** Patients the doctor has finished with who have no bill yet. */
export async function waitingToPay(user: ClinicUser, opts: { when: 'today' | 'earlier'; q?: string }) {
  const t = tables(user.schema);
  const day = today();
  const text = opts.q?.trim().toLowerCase();
  const { rows } = await sql<{
    id: string;
    patient_id: string;
    full_name: string;
    patient_number: string;
    queue_number: number;
    local_date: string;
    start_at: Date;
    display_name: string;
    session_id: string;
    draft_id: string | null;
  }>`
    SELECT a.id, a.patient_id, p.full_name, p.patient_number, a.queue_number, s.local_date, s.start_at, d.display_name, s.id AS session_id, i.id AS draft_id
    FROM ${t('appointments')} a
    JOIN ${t('patients')} p ON p.id = a.patient_id AND p.status = 'ACTIVE'
    JOIN ${t('consultation_sessions')} s ON s.id = a.session_id
    JOIN ${t('doctors')} d ON d.id = s.doctor_id
    JOIN ${t('queue_entries')} q ON q.appointment_id = a.id
    LEFT JOIN ${t('clinical_encounters')} e ON e.appointment_id = a.id
    LEFT JOIN ${t('invoices')} i ON i.appointment_id = a.id AND i.status <> 'VOIDED'
    WHERE a.status = 'CONFIRMED' AND (q.state = 'COMPLETED' OR e.status = 'SIGNED') AND (i.id IS NULL OR i.status = 'DRAFT')
      AND ${opts.when === 'today' ? sql`s.local_date = ${day}::date` : sql`s.local_date < ${day}::date AND s.local_date >= ${addDays(day, -60)}::date`}
      ${text ? sql`AND (lower(p.full_name) LIKE ${like(text)} OR lower(p.patient_number) LIKE ${like(text)} OR lower(a.booking_reference) LIKE ${like(text)})` : sql``}
    ORDER BY s.local_date DESC, s.start_at, a.queue_number
    LIMIT 200`.execute(clinicDb(user.schema));
  return rows;
}

/** A patient's bookings that could be charged now: today's, or ones the doctor finished. */
export async function unbilled(user: ClinicUser, patientId: string) {
  const day = today();
  return clinicDb(user.schema)
    .selectFrom('appointments as a')
    .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .leftJoin('queue_entries as q', 'q.appointment_id', 'a.id')
    .leftJoin('invoices as i', (j) => j.onRef('i.appointment_id', '=', 'a.id').on('i.status', '<>', 'VOIDED'))
    .select(['a.id', 'a.queue_number', 's.local_date', 'd.display_name', 'q.state'])
    .where('a.patient_id', '=', patientId)
    .where('a.status', '=', 'CONFIRMED')
    .where('i.id', 'is', null)
    .where((eb) => eb.or([eb('s.local_date', '=', day), eb.and([eb('q.state', '=', 'COMPLETED'), eb('s.local_date', '>=', addDays(day, -60))])]))
    .orderBy('s.local_date', 'desc')
    .limit(20)
    .execute();
}

/** What the till shows for one visit, including the medicines on a signed prescription. */
export async function visitForTill(user: ClinicUser, bookingId: string) {
  const c = clinicDb(user.schema);
  const v = await c
    .selectFrom('appointments as a')
    .innerJoin('patients as p', 'p.id', 'a.patient_id')
    .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .select(['a.id', 'a.queue_number', 'a.patient_id', 'a.status', 'p.full_name', 'p.patient_number', 's.local_date', 'd.display_name'])
    .where('a.id', '=', bookingId)
    .executeTakeFirst();
  if (!v) return null;
  const [rx, open] = await Promise.all([
    c
      .selectFrom('prescriptions as r')
      .innerJoin('clinical_encounters as e', 'e.id', 'r.encounter_id')
      .select('r.id')
      .where('e.appointment_id', '=', bookingId)
      .where('r.status', '=', 'SIGNED')
      .executeTakeFirst(),
    c.selectFrom('invoices').select(['id', 'status']).where('appointment_id', '=', bookingId).where('status', '<>', 'VOIDED').executeTakeFirst(),
  ]);
  const medicines = rx
    ? await c
        .selectFrom('prescription_items')
        .select(['id', 'medicine_name', 'strength', 'dosage_form', 'dose', 'frequency', 'duration', 'quantity'])
        .where('prescription_id', '=', rx.id)
        .orderBy('sort_order')
        .execute()
    : [];
  return { ...v, rxId: rx?.id ?? null, medicines, bill: open ?? null };
}
