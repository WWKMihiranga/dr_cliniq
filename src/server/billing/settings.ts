import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { billSettings, clinicDetails, patientNotice, service, serviceEdit } from '@/lib/billing-validation';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database } from '../db';
import type { PayMethod } from '../db/clinic-types';
import { UserError } from '../errors';

const STALE = 'Someone else changed these settings. Reload the page and try again.';

/** Who did what with money. Cannot be edited later. */
export async function noteMoney(
  tx: Kysely<Database>,
  user: ClinicUser,
  action: string,
  type: string,
  id: string | null,
  details: Record<string, unknown> = {},
) {
  await tx
    .insertInto('billing_audit_events')
    .values({ id: randomUUID(), actor_id: user.userId, action, entity_type: type, entity_id: id, details: JSON.stringify({ role: user.role, ...details }) })
    .execute();
}

export const getSettings = (c: Kysely<Database>) => c.selectFrom('billing_settings').selectAll().executeTakeFirstOrThrow();
export type Settings = Awaited<ReturnType<typeof getSettings>>;
export const readSettings = (user: ClinicUser) => getSettings(clinicDb(user.schema));

async function change(user: ClinicUser, version: number, set: Record<string, unknown>, what: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const done = await tx
        .updateTable('billing_settings')
        .set({ ...set, updated_by: user.userId, updated_at: new Date(), version: sql`version + 1` })
        .where('version', '=', version)
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new UserError(STALE);
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: what, targetType: 'clinic', targetId: user.tenantId }, tx);
    });
}

export const saveClinicDetails = (user: ClinicUser, v: z.infer<typeof clinicDetails>) =>
  change(user, v.version, { display_name: v.displayName, address: v.address, contact: v.contact }, 'clinic.details_changed');

export const savePatientNotice = (user: ClinicUser, v: z.infer<typeof patientNotice>) =>
  change(user, v.version, { privacy_contact: v.privacyContact, records_kept: v.recordsKept }, 'clinic.notice_changed');

export const saveBillSettings = (user: ClinicUser, v: z.infer<typeof billSettings>) =>
  change(
    user,
    v.version,
    {
      allowed_methods: `{${v.methods.join(',')}}`,
      cashier_may_discount: v.cashierMayDiscount,
      receipt_footer: v.receiptFooter,
      invoice_prefix: v.invoicePrefix,
      receipt_prefix: v.receiptPrefix,
      payment_prefix: v.paymentPrefix,
      credit_prefix: v.creditPrefix,
      tax_registered: v.taxRegistered,
      tax_registration_no: v.taxNo,
      vat_rate: v.vatRate,
      document_mode: v.taxInvoice ? 'VAT_TAX_INVOICE' : 'ORDINARY_RECEIPT',
    },
    'billing.settings_changed',
  );

export const mayDiscount = (user: ClinicUser, s: Pick<Settings, 'cashier_may_discount'>) => user.role === 'MANAGER' || s.cashier_may_discount;
export const methodsOf = (s: Settings): PayMethod[] => s.allowed_methods;

// ---- prices ----

const ORDER = sql`array_position(ARRAY['FEE','MEDICINE','PROCEDURE','LAB','OTHER'], category), on_every_visit DESC, price DESC, lower(name)`;
export async function listServices(user: ClinicUser, opts: { active?: boolean } = {}) {
  let q = clinicDb(user.schema)
    .selectFrom('billing_services')
    .select(['id', 'code', 'name', 'description', 'price', 'tax_classification', 'category', 'on_every_visit', 'active'])
    .orderBy(ORDER);
  if (opts.active !== undefined) q = q.where('active', '=', opts.active);
  return q.execute();
}
export type Service = Awaited<ReturnType<typeof listServices>>[number];

const taken = (error: unknown) => {
  if ((error as { code?: string }).code === '23505') throw new UserError('Another price already uses this code', 'code');
  throw error;
};

export async function addService(user: ClinicUser, v: z.infer<typeof service>): Promise<string> {
  const id = randomUUID();
  const base =
    v.name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 14) || 'ITEM';
  const code = v.code ?? `${base.length < 2 ? `${base}_X` : base}_${id.slice(0, 4).toUpperCase()}`;
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await tx
        .insertInto('billing_services')
        .values({
          id,
          code,
          name: v.name,
          description: v.description,
          price: v.price,
          category: v.category,
          tax_classification: v.tax,
          on_every_visit: v.onEveryVisit,
          created_by: user.userId,
        })
        .execute();
      await noteMoney(tx, user, 'price.added', 'service', id, { name: v.name, price: v.price });
    })
    .catch(taken);
  return id;
}

export async function editService(user: ClinicUser, v: z.infer<typeof serviceEdit>) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const old = await tx.selectFrom('billing_services').select(['price', 'code']).where('id', '=', v.id).forUpdate().executeTakeFirst();
      if (!old) throw new UserError('This price could not be found.');
      await tx
        .updateTable('billing_services')
        .set({
          name: v.name,
          description: v.description,
          price: v.price,
          category: v.category,
          tax_classification: v.tax,
          on_every_visit: v.onEveryVisit,
          code: v.code ?? old.code,
          updated_at: new Date(),
        })
        .where('id', '=', v.id)
        .execute();
      await noteMoney(tx, user, 'price.changed', 'service', v.id, { from: old.price, to: v.price });
    })
    .catch(taken);
}

/** Removed for good only when no bill ever used it. Otherwise it is hidden from new bills. */
export async function removeService(user: ClinicUser, id: string): Promise<'removed' | 'hidden'> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const s = await tx.selectFrom('billing_services').select('id').where('id', '=', id).forUpdate().executeTakeFirst();
      if (!s) throw new UserError('This price could not be found.');
      const used = await tx.selectFrom('invoice_items').select('id').where('service_id', '=', id).limit(1).executeTakeFirst();
      if (used) await tx.updateTable('billing_services').set({ active: false, updated_at: new Date() }).where('id', '=', id).execute();
      else await tx.deleteFrom('billing_services').where('id', '=', id).execute();
      await noteMoney(tx, user, used ? 'price.hidden' : 'price.removed', 'service', id);
      return used ? 'hidden' : 'removed';
    });
}

export async function showService(user: ClinicUser, id: string) {
  await clinicDb(user.schema).updateTable('billing_services').set({ active: true, updated_at: new Date() }).where('id', '=', id).execute();
}
