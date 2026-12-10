import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import pg from 'pg';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bill as billRule, billSettings, charge as chargeRule, credit, payment, refund, service } from '@/lib/billing-validation';
import { doctorEdit, doctor as doctorRule, patient as patientRule } from '@/lib/clinic-validation';
import { draft, medicine } from '@/lib/clinical-validation';
import { today } from '@/lib/time';
import type { ClinicUser } from '@/server/auth/session';
import {
  chargeBill,
  dropDraft,
  issueDraft,
  listBills,
  readBill,
  readReceipt,
  saveDraft,
  unbilled,
  visitForTill,
  voidBill,
  waitingToPay,
} from '@/server/billing/bills';
import { readOverview, todayMoney } from '@/server/billing/overview';
import { creditBill, giveBack, listPayments, takePayment, takers } from '@/server/billing/payments';
import { buildReport } from '@/server/billing/reports';
import { addService, editService, listServices, readSettings, removeService, saveBillSettings } from '@/server/billing/settings';
import { cancelBooking, createBooking } from '@/server/clinic/bookings';
import { catalog, createDoctor, getDoctor, reviewCredentials, updateDoctor } from '@/server/clinic/doctors';
import { closePatient, createPatient } from '@/server/clinic/patients';
import { readPrescription, readVisit, signVisit, startVisit } from '@/server/clinical/visits';
import { clinicDb, db } from '@/server/db';
import { approveRegistration } from '@/server/platform/clinics';
import { callNext, checkIn, moveSession } from '@/server/queue/queue';

const run = randomUUID().slice(0, 8);
let a: ClinicUser;
let b: ClinicUser;
let cashier: ClinicUser;
let adminId = '';
let n = 1000 + Math.floor(Math.random() * 8000);
type Doc = { user: ClinicUser; id: string };
const failed = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'rejected').map((x) => (x as PromiseRejectedResult).reason);
const as = (u: ClinicUser, role: ClinicUser['role']): ClinicUser => ({ ...u, role });

async function clinic(label: string): Promise<ClinicUser> {
  const reg = await db()
    .insertInto('registrations')
    .values({
      clinic_name: `${label} ${run}`,
      owner_name: 'Owner',
      email: `${label.toLowerCase()}_${run}@example.com`,
      mobile: '+94771234567',
      address: 'x road',
      password_hash: 'x',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await approveRegistration(reg.id, adminId);
  const t = await db()
    .selectFrom('registrations as r')
    .innerJoin('tenants as t', 't.id', 'r.tenant_id')
    .innerJoin('memberships as m', 'm.tenant_id', 't.id')
    .select(['t.id', 't.schema_name', 'm.user_id'])
    .where('r.id', '=', reg.id)
    .executeTakeFirstOrThrow();
  return {
    sessionId: '',
    userId: t.user_id,
    name: 'Owner',
    email: '',
    mfaState: 'DONE',
    role: 'MANAGER',
    tenantId: t.id,
    clinicName: label,
    schema: t.schema_name,
  };
}
async function doc(u: ClinicUser, verified = true): Promise<Doc> {
  const [s, q] = await Promise.all([catalog('specialization'), catalog('qualification')]);
  const id = await createDoctor(
    u,
    doctorRule.parse({ fullName: `Dr ${randomUUID().slice(0, 6)}`, specializationId: s[0]!.id, qualificationId: q[0]!.id, contactNumber: '0771234567' }),
  );
  const person = await db()
    .insertInto('users')
    .values({ name: 'Doctor', email: `d_${randomUUID()}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  await clinicDb(u.schema).insertInto('doctor_user_links').values({ id: randomUUID(), doctor_id: id, user_id: person.id }).execute();
  if (verified) await reviewCredentials(u, id, 'VERIFIED');
  return { id, user: { ...u, userId: person.id, role: 'DOCTOR' } };
}
async function ses(u: ClinicUser, doctorId: string) {
  const id = randomUUID();
  await clinicDb(u.schema)
    .insertInto('consultation_sessions')
    .values({
      id,
      doctor_id: doctorId,
      local_date: today(),
      start_at: sql`now() - interval '1 hour'` as never,
      end_at: sql`now() + interval '3 hours'` as never,
      timezone: 'Asia/Colombo',
      capacity: 30,
      expected_duration_minutes: 10,
      created_by: u.userId,
    })
    .execute();
  await clinicDb(u.schema)
    .updateTable('consultation_sessions')
    .set({ status: 'CANCELLED' })
    .where('doctor_id', '=', doctorId)
    .where('id', '<>', id)
    .where('status', '=', 'SCHEDULED')
    .execute();
  return id;
}
const pat = (u: ClinicUser) =>
  createPatient(u, patientRule.parse({ fullName: `Pat ${randomUUID().slice(0, 8)}`, phone: `07${String(10000000 + n++).slice(0, 8)}` }), randomUUID());

let fee = '';
let meds = '';
const line = (serviceId: string, unitPrice: string, quantity = 1, discount = '0') => ({ serviceId, quantity, unitPrice, discount });
const billOf = (patientId: string, items: ReturnType<typeof line>[], expected: string, extra: Record<string, unknown> = {}) =>
  billRule.parse({ id: null, version: null, patientId, bookingId: null, items, expected, key: randomUUID(), ...extra });
const chargeOf = (patientId: string, items: ReturnType<typeof line>[], expected: string, extra: Record<string, unknown> = {}) =>
  chargeRule.parse({ id: null, version: null, patientId, bookingId: null, items, expected, key: randomUUID(), method: 'CASH', ...extra });
const issued = async (total = '2000') => {
  const p = await pat(a);
  const id = await saveDraft(a, billOf(p, [line(meds, total)], total));
  await issueDraft(a, id);
  return { id, p };
};
const pay = (id: string, amount: string, extra: Record<string, unknown> = {}) =>
  payment.parse({ id, amount, method: 'CASH', reference: '', key: randomUUID(), ...extra });
const full = async (id: string, u = a) => {
  const r = await readBill(u, id);
  if (!r) throw new Error('gone');
  return r;
};
const settings = async (change: Record<string, unknown>) => {
  const s = await readSettings(a);
  await saveBillSettings(
    a,
    billSettings.parse({
      methods: ['CASH', 'CARD_EXTERNAL', 'BANK_TRANSFER'],
      invoicePrefix: 'INV',
      receiptPrefix: 'RCT',
      paymentPrefix: 'PAY',
      creditPrefix: 'CN',
      version: s.version,
      ...change,
    }),
  );
};
/** A booked patient the doctor has finished with. */
async function seen(d: Doc, opts: { sign?: boolean } = {}) {
  const s = await ses(a, d.id);
  const p = await pat(a);
  const booking = await createBooking(a, { patientId: p, sessionId: s, source: 'PHONE', notes: null, key: randomUUID() });
  await checkIn(a, booking);
  await moveSession(a, s, 'open');
  await callNext(a, s);
  const v = await startVisit(d.user, d, booking);
  if (opts.sign !== false)
    await signVisit(
      d.user,
      d,
      draft.parse({ id: v, version: 1, complaint: 'Secret cough', medicines: [medicine.parse({ name: 'Sample A', dose: '1', frequency: 'Daily' })] }),
    );
  const free = () =>
    clinicDb(a.schema)
      .updateTable('consultation_sessions')
      .set({
        start_at: sql`now() - interval '400 days' - (random() * interval '300 days')` as never,
        end_at: sql`now() + interval '1 hour'` as never,
        status: 'CLOSED',
      })
      .where('id', '=', s)
      .execute();
  return { s, p, booking, v, free };
}
const owner = async (text: string, values: unknown[] = []) => {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return await c.query(text.replaceAll('$S', `"${a.schema}"`), values);
  } finally {
    await c.end();
  }
};

beforeAll(async () => {
  process.env.APP_URL = 'http://localhost:3000';
  const u = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `b_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  adminId = u.id;
  [a, b] = [await clinic('Ba'), await clinic('Bb')];
  const till = await db()
    .insertInto('users')
    .values({ name: 'Till Person', email: `t_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  cashier = { ...a, userId: till.id, role: 'CASHIER' };
  const list = await listServices(a);
  fee = list.find((s) => s.code === 'DOC_CONSULT')?.id ?? '';
  meds = list.find((s) => s.code === 'MEDICINES')?.id ?? '';
});
beforeEach(() => settings({}));

describe('the till', () => {
  it('makes, numbers and pays a bill in one step', async () => {
    const p = await pat(a);
    const r = await chargeBill(cashier, chargeOf(p, [line(fee, '1500'), line(meds, '333.33', 3)], '2499.99', { method: 'CARD_EXTERNAL', reference: 'SLIP 9' }));
    const bill = await full(r.id);
    expect(bill).toMatchObject({ status: 'ISSUED', settlement: 'PAID', invoice_total: '2499.99', balance: '0.00' });
    expect(bill.invoice_number).toMatch(/^INV-\d{6}$/);
    expect(bill.payments[0]).toMatchObject({ amount: '2499.99', external_reference: 'SLIP 9' });
    expect(bill.payments[0]?.receipt_number).toMatch(/^RCT-\d{6}$/);
    expect(bill.who(bill.issued_by)).toBe('Till Person');
    expect((await readReceipt(a, r.paymentId))?.bill.id).toBe(r.id);
  });

  it('charges once when pressed many times, and refuses the same press with other items', async () => {
    const p = await pat(a);
    const c = chargeOf(p, [line(fee, '1500')], '1500');
    const all = await Promise.all(Array.from({ length: 6 }, () => chargeBill(cashier, c)));
    expect(new Set(all.map((x) => x.id)).size).toBe(1);
    expect(new Set(all.map((x) => x.paymentId)).size).toBe(1);
    expect((await listBills(a, { patientId: p })).totals.n).toBe(1);
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1600')], '1600', { key: c.key }))).rejects.toThrow('earlier version');
  });

  it('charges a saved draft once, and not from an old screen', async () => {
    const p = await pat(a);
    const id = await saveDraft(cashier, billOf(p, [line(fee, '1500')], '1500'));
    expect((await full(id)).invoice_number).toBeNull();
    await saveDraft(cashier, billOf(p, [line(fee, '1500'), line(meds, '100')], '1600', { id, version: 1 }));
    await expect(saveDraft(cashier, billOf(p, [line(fee, '1500')], '1500', { id, version: 1 }))).rejects.toThrow('Someone else');
    const c = chargeOf(p, [line(fee, '1500'), line(meds, '250')], '1750', { id, version: 2 });
    const both = await Promise.all([chargeBill(cashier, c), chargeBill(cashier, c)]);
    expect(both[0]).toEqual(both[1]);
    expect((await full(id)).items).toHaveLength(2);
    expect((await full(id)).paid).toBe('1750.00');
    await expect(saveDraft(cashier, billOf(p, [line(fee, '1500')], '1500', { id, version: 4 }))).rejects.toThrow('already issued');
  });

  it('charges nothing when the screen showed another total', async () => {
    const p = await pat(a);
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1500')], '1400'))).rejects.toThrow('prices changed');
    expect((await listBills(a, { patientId: p })).totals.n).toBe(0);
  });

  it('leaves nothing behind when the payment is refused', async () => {
    await settings({ methods: ['CASH'] });
    const p = await pat(a);
    const before = (await owner('SELECT invoice_seq FROM $S.billing_sequences')).rows[0].invoice_seq;
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1500')], '1500', { method: 'CARD_EXTERNAL' }))).rejects.toThrow('does not take');
    expect((await listBills(a, { patientId: p })).totals.n).toBe(0);
    expect((await owner('SELECT invoice_seq FROM $S.billing_sequences')).rows[0].invoice_seq).toBe(before);
  });

  it('gives every bill its own number without gaps', async () => {
    const people = await Promise.all(Array.from({ length: 8 }, () => pat(a)));
    const made = await Promise.all(people.map((p) => chargeBill(cashier, chargeOf(p, [line(fee, '1500')], '1500'))));
    const numbers = (await Promise.all(made.map((m) => full(m.id)))).map((x) => Number(x.invoice_number?.slice(4))).sort((x, y) => x - y);
    expect((numbers.at(-1) ?? 0) - (numbers[0] ?? 0)).toBe(7);
  });

  it('lets a cashier go under the price only when the manager allows it', async () => {
    const p = await pat(a);
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1500', 1, '100')], '1400'))).rejects.toThrow('Only a manager');
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1000')], '1000'))).rejects.toThrow('Only a manager');
    await expect(chargeBill(a, chargeOf(await pat(a), [line(fee, '1500', 1, '100')], '1400'))).resolves.toBeTruthy();
    await settings({ cashierMayDiscount: 'on' });
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1500', 1, '100')], '1400'))).resolves.toBeTruthy();
    await expect(chargeBill(a, chargeOf(p, [line(fee, '1500', 1, '1500.01')], '0'))).rejects.toThrow('more than its price');
    await expect(chargeBill(a, chargeOf(p, [line(fee, '1500', 1, '1500')], '0'))).rejects.toThrow('nothing to charge');
  });

  it('never lets a cashier go over a set price; items asked each time take what is typed', async () => {
    const p = await pat(a);
    await settings({ cashierMayDiscount: 'on' });
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '5000')], '5000'))).rejects.toThrow('more than the price');
    await settings({});
    await expect(chargeBill(cashier, chargeOf(p, [line(fee, '1500.01')], '1500.01'))).rejects.toThrow('more than the price');
    await expect(saveDraft(cashier, billOf(p, [line(fee, '5000')], '5000'))).rejects.toThrow('more than the price');
    await expect(chargeBill(cashier, chargeOf(p, [line(meds, '4321.50')], '4321.50'))).resolves.toBeTruthy();
    await expect(chargeBill(a, chargeOf(await pat(a), [line(fee, '5000')], '5000'))).resolves.toBeTruthy();
  });

  it('adds VAT only for a registered clinic and a taxable item', async () => {
    const id = await addService(a, service.parse({ name: `Scan ${randomUUID().slice(0, 4)}`, price: '999.99', category: 'LAB', tax: 'TAXABLE' }));
    const p = await pat(a);
    await expect(chargeBill(a, chargeOf(p, [line(id, '999.99')], '999.99'))).resolves.toBeTruthy();
    const draftId = await saveDraft(a, billOf(p, [line(id, '999.99')], '999.99'));
    await settings({ taxRegistered: 'on', taxNo: 'VAT 1', vatRate: '18', taxInvoice: 'on' });
    await expect(issueDraft(a, draftId)).rejects.toThrow('VAT settings changed');
    await expect(chargeBill(a, chargeOf(p, [line(id, '999.99'), line(fee, '1500')], '2499.99'))).rejects.toThrow('prices changed');
    // 18% of 999.99 is 179.9982
    const r = await chargeBill(a, chargeOf(p, [line(id, '999.99'), line(fee, '1500')], '2679.99'));
    const bill = await full(r.id);
    expect(bill).toMatchObject({ tax_total: '180.00', invoice_total: '2679.99' });
    expect(bill.clinic).toMatchObject({ taxNo: 'VAT 1', taxInvoice: true });
    await settings({});
    expect((await full(r.id)).clinic.taxInvoice).toBe(true);
  });

  it('refuses closed patients, other people’s bookings, cancelled bookings and hidden prices', async () => {
    const d = await doc(a);
    const s = await ses(a, d.id);
    const [p, other] = [await pat(a), await pat(a)];
    const booking = await createBooking(a, { patientId: p, sessionId: s, source: 'PHONE', notes: null, key: randomUUID() });
    await expect(saveDraft(a, billOf(other, [line(fee, '1500')], '1500', { bookingId: booking }))).rejects.toThrow('another patient');
    await cancelBooking(a, booking, 'changed mind');
    await expect(saveDraft(a, billOf(p, [line(fee, '1500')], '1500', { bookingId: booking }))).rejects.toThrow('cancelled or moved');
    await closePatient(a, other, 'moved away');
    await expect(saveDraft(a, billOf(other, [line(fee, '1500')], '1500'))).rejects.toThrow('closed');
    const sv = await addService(a, service.parse({ name: 'Old thing', price: '10', category: 'OTHER' }));
    await saveDraft(a, billOf(p, [line(sv, '10')], '10'));
    expect(await removeService(a, sv)).toBe('hidden');
    expect((await listServices(a)).find((x) => x.id === sv)?.active).toBe(false);
    await expect(saveDraft(a, billOf(p, [line(sv, '10')], '10'))).rejects.toThrow('no longer offered');
  });

  it('allows one live bill for each visit, even from two desks', async () => {
    const d = await doc(a);
    const v = await seen(d);
    const r = await Promise.allSettled([1, 2, 3].map(() => chargeBill(cashier, chargeOf(v.p, [line(fee, '1500')], '1500', { bookingId: v.booking }))));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(failed(r).every((e) => String(e.message).includes('already has a bill'))).toBe(true);
  });
});

describe('who is waiting to pay', () => {
  it('lists finished visits until they are billed, with the medicines and nothing else from the notes', async () => {
    const d = await doc(a);
    const v = await seen(d);
    const open = await seen(await doc(a), { sign: false });
    const list = await waitingToPay(cashier, { when: 'today' });
    expect(list.map((x) => x.id)).toContain(v.booking);
    expect(list.map((x) => x.id)).not.toContain(open.booking);
    expect((await unbilled(cashier, v.p)).map((x) => x.id)).toEqual([v.booking]);
    const till = await visitForTill(cashier, v.booking);
    expect(till?.medicines.map((m) => m.medicine_name)).toEqual(['Sample A']);
    expect(JSON.stringify(till)).not.toContain('Secret');
    const id = await saveDraft(cashier, billOf(v.p, [line(fee, '1500')], '1500', { bookingId: v.booking }));
    expect((await waitingToPay(cashier, { when: 'today' })).find((x) => x.id === v.booking)?.draft_id).toBe(id);
    await issueDraft(cashier, id);
    expect((await waitingToPay(cashier, { when: 'today' })).map((x) => x.id)).not.toContain(v.booking);
    await voidBill(a, id, 'wrong person');
    expect((await waitingToPay(cashier, { when: 'today' })).map((x) => x.id)).toContain(v.booking);
  });
});

describe('money after the bill', () => {
  it('takes part payments up to the total and no further, even from two desks', async () => {
    const { id } = await issued('2000');
    await takePayment(cashier, pay(id, '500'));
    expect((await full(id)).settlement).toBe('PART');
    const r = await Promise.allSettled(Array.from({ length: 5 }, () => takePayment(cashier, pay(id, '1000'))));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await full(id)).balance).toBe('500.00');
    await expect(takePayment(cashier, pay(id, '500.01'))).rejects.toThrow('Only Rs 500.00');
    await takePayment(cashier, pay(id, '500', { method: 'BANK_TRANSFER', reference: 'TRF' }));
    expect((await full(id)).settlement).toBe('PAID');
    await expect(takePayment(cashier, pay(id, '1'))).rejects.toThrow('already paid');
  });

  it('records one payment per press', async () => {
    const { id } = await issued();
    const x = pay(id, '300');
    await Promise.all([takePayment(a, x), takePayment(a, x), takePayment(a, x)]);
    expect((await full(id)).paid).toBe('300.00');
    await expect(takePayment(a, { ...x, amount: '400.00' })).rejects.toThrow('different amount');
  });

  it('gives back at most what was paid, once per press', async () => {
    const { id } = await issued('1000');
    const paid = await takePayment(a, pay(id, '1000'));
    const r = (amount: string, key = randomUUID()) => refund.parse({ id: paid, amount, method: 'CASH', reason: 'Wrong item', key });
    const out = await Promise.allSettled(Array.from({ length: 5 }, () => giveBack(a, r('400'))));
    expect(out.filter((x) => x.status === 'fulfilled')).toHaveLength(2);
    const last = r('200');
    await Promise.all([giveBack(a, last), giveBack(a, last)]);
    expect(await full(id)).toMatchObject({ refunded: '1000.00', settlement: 'UNPAID', balance: '1000.00' });
    await expect(giveBack(a, r('1'))).rejects.toThrow('already given back');
  });

  it('credits at most the bill, and shows money to give back when it was already paid', async () => {
    const { id } = await issued('1000');
    const paid = await takePayment(a, pay(id, '1000'));
    const c = (amount: string) => credit.parse({ id, amount, reason: 'Not given', key: randomUUID() });
    await creditBill(a, c('300'));
    expect(await full(id)).toMatchObject({ settlement: 'EXCESS', balance: '-300.00' });
    await giveBack(a, refund.parse({ id: paid, amount: '300', method: 'CASH', reason: 'Credit', key: randomUUID() }));
    expect((await full(id)).settlement).toBe('PAID');
    const out = await Promise.allSettled([creditBill(a, c('500')), creditBill(a, c('500'))]);
    expect(out.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    await expect(creditBill(a, c('500'))).rejects.toThrow('At most Rs 200.00');
    const other = await issued('500');
    await creditBill(a, credit.parse({ id: other.id, amount: '500', reason: 'All of it', key: randomUUID() }));
    expect((await full(other.id)).settlement).toBe('CREDITED');
  });

  it('cancels only untouched bills, and deletes only drafts', async () => {
    const { id } = await issued();
    await expect(dropDraft(a, id)).rejects.toThrow('already issued');
    await takePayment(a, pay(id, '1'));
    await expect(voidBill(a, id, 'oops')).rejects.toThrow('already taken');
    const two = await issued();
    await voidBill(a, two.id, 'oops');
    await expect(takePayment(a, pay(two.id, '1'))).rejects.toThrow('cancelled');
    await expect(voidBill(a, two.id, 'again')).rejects.toThrow('Only an issued');
    const p = await pat(a);
    const three = await saveDraft(a, billOf(p, [line(fee, '1500')], '1500'));
    await expect(takePayment(a, pay(three, '1'))).rejects.toThrow('Issue the bill first');
    await dropDraft(a, three);
    expect(await readBill(a, three)).toBeNull();
  });

  it('never lets one clinic reach another’s bills', async () => {
    const { id } = await issued();
    const paid = await takePayment(a, pay(id, '10'));
    expect(await readBill(b, id)).toBeNull();
    expect(await readReceipt(b, paid)).toBeNull();
    await expect(takePayment(b, pay(id, '1'))).rejects.toThrow('could not be found');
    await expect(voidBill(b, id, 'x reason')).rejects.toThrow('could not be found');
    expect((await listBills(b, {})).totals.n).toBe(0);
  });
});

describe('the database itself refuses', () => {
  it('changes to issued bills, their items, payments and history', async () => {
    const { id } = await issued('700');
    const paid = await takePayment(a, pay(id, '700'));
    await giveBack(a, refund.parse({ id: paid, amount: '100', method: 'CASH', reason: 'Test', key: randomUUID() }));
    for (const [text, why] of [
      [`UPDATE $S.invoices SET invoice_total = 1, subtotal = 1 WHERE id = '${id}'`, 'cannot be changed'],
      [`UPDATE $S.invoices SET status = 'DRAFT' WHERE id = '${id}'`, 'cannot be changed'],
      [`UPDATE $S.invoices SET status = 'VOIDED' WHERE id = '${id}'`, 'cannot be changed'],
      [`DELETE FROM $S.invoices WHERE id = '${id}'`, 'cannot be changed'],
      [`UPDATE $S.invoice_items SET unit_price = 1 WHERE invoice_id = '${id}'`, 'cannot be changed'],
      [`DELETE FROM $S.invoice_items WHERE invoice_id = '${id}'`, 'cannot be changed'],
      [`UPDATE $S.payments SET amount = 1 WHERE id = '${paid}'`, 'permission denied'],
      [`DELETE FROM $S.payments WHERE id = '${paid}'`, 'permission denied'],
      ['DELETE FROM $S.payment_refunds', 'permission denied'],
      ['UPDATE $S.invoice_credit_notes SET amount = 1', 'permission denied'],
      ['DELETE FROM $S.billing_audit_events', 'permission denied'],
      [
        `INSERT INTO $S.payments (id, payment_reference, receipt_number, invoice_id, amount, method, idempotency_key, recorded_by) VALUES (gen_random_uuid(), 'x1', 'x1', '${id}', 700, 'CASH', 'kkkkkkkk', gen_random_uuid())`,
        'More than the bill',
      ],
      [
        `INSERT INTO $S.payment_refunds (id, refund_reference, payment_id, amount, method, reason, idempotency_key, recorded_by) VALUES (gen_random_uuid(), 'x1', '${paid}', 601, 'CASH', 'x', 'k', gen_random_uuid())`,
        'More than the payment',
      ],
      [
        `INSERT INTO $S.invoice_credit_notes (id, credit_number, invoice_id, amount, reason, idempotency_key, issued_by) VALUES (gen_random_uuid(), 'x1', '${id}', 701, 'x', 'k', gen_random_uuid())`,
        'More than the bill',
      ],
    ] as const)
      await expect(owner(text), text).rejects.toThrow(why);
    const p = await pat(a);
    const d = await saveDraft(a, billOf(p, [line(fee, '1500')], '1500'));
    await expect(
      owner(
        `UPDATE $S.invoices SET status = 'ISSUED', invoice_number = 'Z', issued_at = now(), issued_by = gen_random_uuid(), subtotal = 5, invoice_total = 5 WHERE id = '${d}'`,
      ),
    ).rejects.toThrow('does not match');
    await expect(owner(`UPDATE $S.invoices SET invoice_total = 5 WHERE id = '${d}'`)).rejects.toThrow('invoices_sum_chk');
  });
});

describe('prices and settings', () => {
  it('removes unused prices, hides used ones, and keeps codes apart', async () => {
    const code = `T${randomUUID().slice(0, 6).toUpperCase()}`;
    const v = service.parse({ name: 'Thing', price: '1,250.5', category: 'OTHER', code });
    const id = await addService(a, v);
    expect((await listServices(a)).find((s) => s.id === id)?.price).toBe('1250.50');
    await expect(addService(a, v)).rejects.toMatchObject({ field: 'code' });
    await editService(a, { ...v, id, price: '9.00', code: null });
    expect((await listServices(a)).find((s) => s.id === id)).toMatchObject({ price: '9.00', code });
    expect(await removeService(a, id)).toBe('removed');
    const two = [
      await addService(a, service.parse({ name: 'එක', price: '1', category: 'OTHER' })),
      await addService(a, service.parse({ name: 'එක', price: '1', category: 'OTHER' })),
    ];
    expect(new Set(two).size).toBe(2);
  });

  it('does not let an old settings page win', async () => {
    const s = await readSettings(a);
    await settings({ receiptFooter: 'new' });
    await expect(
      saveBillSettings(
        a,
        billSettings.parse({ methods: 'CASH', invoicePrefix: 'AA', receiptPrefix: 'BB', paymentPrefix: 'CC', creditPrefix: 'DD', version: s.version }),
      ),
    ).rejects.toThrow('Someone else');
  });
});

describe('reports and the overview', () => {
  const on = { from: today(), to: today() };

  it('agree with what was taken, given back and credited', async () => {
    const x = await clinic(`Bc${randomUUID().slice(0, 4)}`);
    const keep = a;
    a = x;
    try {
      const prices = await listServices(x);
      const f = prices.find((s) => s.code === 'DOC_CONSULT')?.id ?? '';
      const m = prices.find((s) => s.code === 'MEDICINES')?.id ?? '';
      const d = await doc(x);
      const v = await seen(d);
      const till = { ...x, role: 'CASHIER' as const, userId: cashier.userId };
      const r = await chargeBill(till, chargeOf(v.p, [line(f, '1500'), line(m, '500')], '2000', { bookingId: v.booking }));
      const walk = await pat(x);
      const w = await chargeBill(x, chargeOf(walk, [line(m, '300')], '300', { method: 'CARD_EXTERNAL' }));
      const later = await saveDraft(x, billOf(walk, [line(m, '50')], '50'));
      await issueDraft(x, later);
      await giveBack(x, refund.parse({ id: r.paymentId, amount: '200', method: 'CASH', reason: 'Less medicine', key: randomUUID() }));
      await creditBill(x, credit.parse({ id: r.id, amount: '200', reason: 'Less medicine', key: randomUUID() }));
      const gone = await saveDraft(x, billOf(walk, [line(m, '9999')], '9999'));
      await issueDraft(x, gone);
      await voidBill(x, gone, 'mistake');

      const money = await buildReport(till, 'money', on, 'screen');
      expect(money.rows).toHaveLength(1);
      expect(money.rows[0]).toMatchObject({
        billed: '2350.00',
        cash: '2000.00',
        card: '300.00',
        taken: '2300.00',
        refunds: '200.00',
        credits: '200.00',
        net: '2100.00',
      });
      expect(Object.fromEntries(money.summary.map((s) => [s.label, s.value]))).toMatchObject({
        'Cash, after cash given back': '1800.00',
        'Still owed on these bills': '50.00',
      });
      expect((await buildReport(x, 'money', { ...on, by: cashier.userId }, 'screen')).rows[0]).toMatchObject({ taken: '2000.00', refunds: '0.00' });
      expect((await buildReport(x, 'money', { ...on, method: 'CARD_EXTERNAL' }, 'screen')).rows[0]).toMatchObject({ taken: '300.00', cash: '0.00' });

      const bills = await buildReport(till, 'bills', on, 'screen');
      expect(bills.rows).toHaveLength(4);
      expect(bills.summary.find((s) => s.label === 'Left to pay')?.value).toBe('50.00');

      const income = await buildReport(x, 'income', on, 'screen');
      expect(income.rows).toHaveLength(2);
      expect(income.rows[0]).toMatchObject({ net: '1800.00', billed: '2000.00', sessions: 1, share: '85.7' });
      expect(income.rows[1]).toMatchObject({ doctor: 'No booking', net: '300.00', billed: '350.00', share: '14.3' });
      const bySession = await buildReport(x, 'sessions', on, 'screen');
      expect(bySession.rows.map((y) => y.net)).toEqual(['1800.00', '300.00']);
      expect((await buildReport(x, 'doctors', on, 'screen')).rows[0]).toMatchObject({ held: 1, booked: 1, seen: 1, billed: '2000.00' });
      expect((await buildReport(x, 'bookings', on, 'screen')).rows[0]).toMatchObject({ status: 'Seen', source: 'Phone call' });
      expect((await buildReport(x, 'patients', on, 'screen')).rows).toHaveLength(2);

      const o = await readOverview(x, on);
      expect(o.people).toMatchObject({ booked: 1, seen: 1, fresh: 1 });
      expect(o.money).toMatchObject({ billed: '2350.00', taken: '2300.00', refunds: '200.00', owed: '50.00' });
      expect(o.days).toHaveLength(1);
      expect(o.change.taken).toBeNull();
      const one = await readOverview(x, { ...on, doctorId: d.id });
      expect(one.money).toMatchObject({ billed: '2000.00', taken: '2000.00', owed: '0' });
      expect((await readOverview(x, { ...on, sessionId: v.s })).people.booked).toBe(1);
      expect((await todayMoney(till)).taken).toBe('2300.00');

      expect((await listPayments(x, { q: 'RCT-000001' })).items).toHaveLength(1);
      expect((await listPayments(x, { method: 'CARD_EXTERNAL', ...on })).totals.taken).toBe('300.00');
      expect((await takers(x)).map((y) => y.name)).toContain('Till Person');
      expect((await listBills(x, { state: 'OPEN' })).items.map((y) => y.id)).toEqual([later]);
      expect((await listBills(x, { state: 'VOIDED' })).items.map((y) => y.id)).toEqual([gone]);
      expect((await listBills(x, { state: 'PAID', ...on })).items.map((y) => y.id).sort()).toEqual([r.id, w.id].sort());
      await buildReport(x, 'money', on, 'csv');
      expect((await clinicDb(x.schema).selectFrom('billing_audit_events').select('action').where('action', '=', 'report.exported').execute()).length).toBe(1);
      await v.free();
    } finally {
      a = keep;
    }
  });

  it('are closed to people who should not see money', async () => {
    for (const role of ['RECEPTIONIST', 'DOCTOR'] as const) {
      await expect(buildReport(as(a, role), 'money', on, 'screen')).rejects.toThrow('cannot see');
      await expect(todayMoney(as(a, role))).rejects.toThrow('cannot see');
    }
    for (const kind of ['income', 'sessions', 'doctors', 'patients', 'bookings'] as const)
      await expect(buildReport(cashier, kind, on, 'screen')).rejects.toThrow('cannot see');
    await expect(readOverview(cashier, on)).rejects.toThrow('cannot see');
  });
});

describe('the SLMC number', () => {
  it('prints only while the papers are checked, and changing it asks for a new check', async () => {
    const d = await doc(a, false);
    const edit = async (councilNumber: string) => {
      const now = await getDoctor(a, d.id);
      if (!now) throw new Error('gone');
      await updateDoctor(
        a,
        doctorEdit.parse({
          id: d.id,
          version: now.version,
          fullName: now.full_name,
          specializationId: now.specialization_id,
          qualificationId: now.qualification_id,
          contactNumber: '',
          councilNumber,
        }),
      );
    };
    const number = `${Math.floor(Math.random() * 1e8)}`;
    await edit(` ${number} `);
    await reviewCredentials(a, d.id, 'VERIFIED');
    const v = await seen(d);
    const rx = (await readVisit(d.user, d, v.v))?.signedRx?.id ?? '';
    expect((await readPrescription(d.user, d, rx))?.council_number).toBe(number);
    await edit('55555X');
    expect((await getDoctor(a, d.id))?.credential_review_status).toBe('PENDING_REVIEW');
    expect((await readPrescription(d.user, d, rx))?.council_number).toBeNull();
    const other = await doc(a);
    const o = await getDoctor(a, other.id);
    await expect(
      updateDoctor(
        a,
        doctorEdit.parse({
          id: other.id,
          version: o?.version,
          fullName: 'Dr Copy',
          specializationId: o?.specialization_id,
          qualificationId: o?.qualification_id,
          contactNumber: '',
          councilNumber: '55555x',
        }),
      ),
    ).rejects.toMatchObject({ field: 'councilNumber' });
    await v.free();
  });
});
