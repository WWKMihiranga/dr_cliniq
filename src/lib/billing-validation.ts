import { z } from 'zod';
import { cents, dbCents, plain } from './money';
import { text } from './validation';

export const METHODS = ['CASH', 'CARD_EXTERNAL', 'BANK_TRANSFER'] as const;
export const KINDS = ['FEE', 'MEDICINE', 'PROCEDURE', 'LAB', 'OTHER'] as const;
export const TAX_KINDS = ['UNCLASSIFIED', 'TAXABLE', 'EXEMPT'] as const;

/** Normalised to "1500.00". */
export const money = z
  .string()
  .refine((v) => cents(v) !== null, { message: 'Enter an amount, such as 1500 or 1500.50' })
  .transform((v) => plain(cents(v) ?? 0n));
export const someMoney = money.refine((v) => dbCents(v) > 0n, { message: 'Enter an amount above zero' });

const optional = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => v?.trim() || null)
    .pipe(z.string().max(max, `Use ${max} characters or fewer`).nullable());
const lines = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) => v?.trim().replace(/\r\n/g, '\n') ?? '')
    .pipe(z.string().max(max, `Use ${max} characters or fewer`));
const tick = z
  .literal('on')
  .optional()
  .transform((v) => v === 'on');
const prefix = z
  .string()
  .transform((v) => v.trim().toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9]{2,8}$/, 'Use 2 to 8 letters or numbers'));
export const key = z.string().min(8).max(80);
const version = z.coerce.number().int().min(1);

export const clinicDetails = z.object({ displayName: text(2, 160, 'Enter the clinic name'), address: lines(300), contact: lines(160), version });

export const patientNotice = z.object({ privacyContact: lines(160), recordsKept: lines(200), version });

export const billSettings = z
  .object({
    methods: z.preprocess((v) => (typeof v === 'string' ? [v] : (v ?? [])), z.array(z.enum(METHODS)).min(1, 'Choose at least one')),
    cashierMayDiscount: tick,
    receiptFooter: lines(400),
    invoicePrefix: prefix,
    receiptPrefix: prefix,
    paymentPrefix: prefix,
    creditPrefix: prefix,
    taxRegistered: tick,
    taxNo: optional(40),
    vatRate: z
      .string()
      .optional()
      .transform((v) => v?.trim() || null)
      .refine((v) => v === null || (/^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) <= 100), { message: 'Enter a rate from 0 to 100' }),
    taxInvoice: tick,
    version,
  })
  .superRefine((v, ctx) => {
    const all = [v.invoicePrefix, v.receiptPrefix, v.paymentPrefix, v.creditPrefix];
    if (new Set(all).size < all.length) ctx.addIssue({ code: 'custom', path: ['invoicePrefix'], message: 'Each kind needs its own letters' });
    if (v.taxRegistered && !v.taxNo) ctx.addIssue({ code: 'custom', path: ['taxNo'], message: 'Enter the registration number' });
    if (v.taxRegistered && !v.vatRate) ctx.addIssue({ code: 'custom', path: ['vatRate'], message: 'Enter the rate' });
    if (v.taxInvoice && !v.taxRegistered) ctx.addIssue({ code: 'custom', path: ['taxInvoice'], message: 'Only a registered clinic can print tax invoices' });
  });

export const service = z.object({
  name: text(2, 120, 'Enter a name'),
  description: optional(300),
  price: money,
  category: z.enum(KINDS, { error: 'Choose one' }),
  tax: z.enum(TAX_KINDS).default('UNCLASSIFIED'),
  onEveryVisit: tick,
  code: z
    .string()
    .optional()
    .transform((v) => v?.trim().toUpperCase().replace(/\s+/g, '_') || null)
    .refine((v) => v === null || /^[A-Z0-9_-]{2,20}$/.test(v), { message: 'Use 2 to 20 letters, numbers or dashes' }),
});
export const serviceEdit = service.extend({ id: z.uuid() });

const item = z.object({ serviceId: z.uuid(), quantity: z.number().int().min(1).max(99), unitPrice: money, discount: money });
export const bill = z.object({
  id: z.uuid().nullable(),
  version: z.number().int().min(1).nullable(),
  patientId: z.uuid(),
  bookingId: z.uuid().nullable(),
  items: z.array(item).min(1, 'Add something to the bill').max(20, 'A bill can have up to 20 lines'),
  /** What the screen showed. If prices or VAT changed meanwhile, nothing is charged. */
  expected: money,
  key,
});
export type Bill = z.infer<typeof bill>;
export const charge = bill.extend({ method: z.enum(METHODS), reference: optional(80) });

const reason = text(3, 400, 'Give a short reason');
export const payment = z.object({ id: z.uuid(), amount: someMoney, method: z.enum(METHODS, { error: 'Choose how they paid' }), reference: optional(80), key });
export const refund = z.object({ id: z.uuid(), amount: someMoney, method: z.enum(METHODS, { error: 'Choose how it was given back' }), reason, key });
export const credit = z.object({ id: z.uuid(), amount: someMoney, reason, key });
export const billReason = z.object({ id: z.uuid(), reason });
