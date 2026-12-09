import 'server-only';
import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { audit } from '../audit';
import { db, ownerPool } from '../db';
import { newClinicSchemaName, quoteClinicSchema, slugify } from '../db/identifiers';
import { migrateClinic } from '../db/migrate';
import type { RegistrationStatus } from '../db/types';
import { UserError } from '../errors';
import { mailReady, sendMail } from '../mail';

export { UserError };

/** Rows per page on the admin lists. */
export const ADMIN_PAGE = 25;
const pageOf = (page: number | undefined) => Math.max(1, Math.floor(page ?? 1) || 1);

export async function listRegistrations(status: RegistrationStatus, asked?: number) {
  const page = pageOf(asked);
  const [items, count] = await Promise.all([
    db()
      .selectFrom('registrations as r')
      .select(['r.id', 'r.clinic_name', 'r.owner_name', 'r.email', 'r.mobile', 'r.address', 'r.rejection_reason', 'r.created_at'])
      // Another request, of any kind, with the same email or clinic name: often the same clinic sending twice.
      .select((eb) =>
        eb
          .selectFrom('registrations as o')
          .select((o) => o.fn.countAll<string>().as('n'))
          .whereRef('o.id', '<>', 'r.id')
          .where(sql<boolean>`(lower(o.email) = lower(r.email) OR lower(o.clinic_name) = lower(r.clinic_name))`)
          .as('repeats'),
      )
      .where('r.status', '=', status)
      .orderBy('r.created_at', 'desc')
      .orderBy('r.id')
      .limit(ADMIN_PAGE)
      .offset((page - 1) * ADMIN_PAGE)
      .execute(),
    db().selectFrom('registrations').select(sql<number>`count(*)::int`.as('n')).where('status', '=', status).executeTakeFirstOrThrow(),
  ]);
  return { items, total: count.n, page };
}

export async function listClinics(asked?: number) {
  const page = pageOf(asked);
  const [items, count] = await Promise.all([
    db()
      .selectFrom('tenants as t')
      .leftJoin('registrations as r', 'r.tenant_id', 't.id')
      .select(['t.id', 't.clinic_name', 't.status', 't.failure_reason', 't.created_at', 'r.owner_name', 'r.email', 'r.mobile', 'r.address'])
      .orderBy('t.created_at', 'desc')
      .orderBy('t.id')
      .limit(ADMIN_PAGE)
      .offset((page - 1) * ADMIN_PAGE)
      .execute(),
    db().selectFrom('tenants').select(sql<number>`count(*)::int`.as('n')).executeTakeFirstOrThrow(),
  ]);
  return { items, total: count.n, page };
}

/** Builds the clinic's private schema. Safe to run again after a failure. */
async function provision(tenantId: string, schemaName: string, clinicName: string) {
  const client = await ownerPool().connect();
  try {
    await client.query('BEGIN');
    await migrateClinic(client, schemaName);
    const schema = quoteClinicSchema(schemaName);
    await client.query(
      `INSERT INTO ${schema}.clinic_profile (id, platform_tenant_id, clinic_name) VALUES (gen_random_uuid(), $1, $2) ON CONFLICT (platform_tenant_id) DO NOTHING`,
      [tenantId, clinicName],
    );
    await client.query(`UPDATE ${schema}.billing_settings SET display_name = $1 WHERE display_name = ''`, [clinicName]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function approveRegistration(id: string, adminId: string) {
  const tenant = await db()
    .transaction()
    .execute(async (tx) => {
      const reg = await tx.selectFrom('registrations').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
      if (!reg) throw new UserError('This request no longer exists.');
      if (reg.status === 'REJECTED') throw new UserError('This request was already rejected.');
      if (reg.status === 'APPROVED' && reg.tenant_id) {
        return tx.selectFrom('tenants').select(['id', 'schema_name', 'clinic_name', 'status']).where('id', '=', reg.tenant_id).executeTakeFirstOrThrow();
      }
      if (!reg.password_hash) throw new UserError('This request cannot be approved.');
      const existing = await tx.selectFrom('users').select('id').where('email', '=', reg.email).executeTakeFirst();
      if (existing) throw new UserError('Someone already uses this email. Ask the clinic to apply with a different one.');
      const user = await tx
        .insertInto('users')
        .values({
          name: reg.owner_name,
          email: reg.email,
          password_hash: reg.password_hash,
          terms_version: reg.terms_version,
          terms_accepted_at: reg.terms_version ? reg.created_at : null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const created = await tx
        .insertInto('tenants')
        .values({
          clinic_name: reg.clinic_name,
          slug: `${slugify(reg.clinic_name).replace(/_/g, '-').slice(0, 60)}-${randomBytes(3).toString('hex')}`,
          schema_name: newClinicSchemaName(reg.clinic_name),
        })
        .returning(['id', 'schema_name', 'clinic_name', 'status'])
        .executeTakeFirstOrThrow();
      await tx.insertInto('memberships').values({ tenant_id: created.id, user_id: user.id, role: 'MANAGER' }).execute();
      await tx
        .updateTable('registrations')
        .set({ status: 'APPROVED', tenant_id: created.id, reviewed_by: adminId, reviewed_at: new Date(), password_hash: null })
        .where('id', '=', id)
        .execute();
      return created;
    });
  if (tenant.status === 'ACTIVE' || tenant.status === 'SUSPENDED') return;
  await retryProvisioning(tenant.id, adminId);
}

export async function retryProvisioning(tenantId: string, adminId: string) {
  const t = await db().selectFrom('tenants').select(['id', 'schema_name', 'clinic_name', 'status']).where('id', '=', tenantId).executeTakeFirst();
  if (!t) throw new UserError('This clinic no longer exists.');
  if (t.status === 'ACTIVE' || t.status === 'SUSPENDED') return;
  try {
    await provision(t.id, t.schema_name, t.clinic_name);
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 300) : 'Unknown error';
    await db().updateTable('tenants').set({ status: 'FAILED', failure_reason: reason, updated_at: new Date() }).where('id', '=', t.id).execute();
    await audit({ actorId: adminId, tenantId: t.id, action: 'clinic.setup_failed', metadata: { reason } });
    throw new UserError('The clinic was approved but its setup did not finish. Open Clinics and try setup again.');
  }
  const opened = await db()
    .updateTable('tenants')
    .set({ status: 'ACTIVE', failure_reason: null, updated_at: new Date() })
    .where('id', '=', t.id)
    .where('status', 'in', ['PROVISIONING', 'FAILED'])
    .executeTakeFirst();
  await audit({ actorId: adminId, tenantId: t.id, action: 'clinic.approved', targetType: 'tenant', targetId: t.id });
  if (opened.numUpdatedRows > 0n) await tellOwner(t.id, t.clinic_name);
}

/** Once, when the clinic opens. Without email set up nothing is sent, as before; the admin tells them. */
async function tellOwner(tenantId: string, clinicName: string) {
  if (!mailReady()) return;
  const owner = await db().selectFrom('registrations').select(['email', 'owner_name']).where('tenant_id', '=', tenantId).executeTakeFirst();
  if (!owner) return;
  // Not awaited: a slow mail server must not hold up the admin's page. sendMail logs its own failures.
  void sendMail(
    owner.email,
    `${clinicName} is ready`,
    `Hello ${owner.owner_name},\n\nYour clinic ${clinicName} is approved. Sign in with the email and password you chose when you registered.\n\n${process.env.APP_URL}/sign-in`,
  );
}

export async function rejectRegistration(id: string, adminId: string, reason: string) {
  const done = await db()
    .updateTable('registrations')
    .set({ status: 'REJECTED', reviewed_by: adminId, reviewed_at: new Date(), rejection_reason: reason, password_hash: null })
    .where('id', '=', id)
    .where('status', '=', 'PENDING')
    .executeTakeFirst();
  if (done.numUpdatedRows === 0n) throw new UserError('This request was already reviewed.');
  await audit({ actorId: adminId, action: 'registration.rejected', targetType: 'registration', targetId: id, metadata: { reason } });
}

export async function setClinicStatus(tenantId: string, to: 'ACTIVE' | 'SUSPENDED', adminId: string) {
  const from = to === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  const done = await db()
    .updateTable('tenants')
    .set({ status: to, updated_at: new Date() })
    .where('id', '=', tenantId)
    .where('status', '=', from)
    .executeTakeFirst();
  if (done.numUpdatedRows === 0n) throw new UserError('The clinic status has already changed. Refresh the page.');
  if (to === 'SUSPENDED') {
    await db().updateTable('sessions').set({ revoked_at: new Date() }).where('tenant_id', '=', tenantId).where('revoked_at', 'is', null).execute();
  }
  await audit({ actorId: adminId, tenantId, action: to === 'ACTIVE' ? 'clinic.reactivated' : 'clinic.suspended' });
}
