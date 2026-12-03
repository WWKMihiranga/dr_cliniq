import 'server-only';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { z } from 'zod';
import type { doctor, doctorEdit } from '@/lib/clinic-validation';
import { audit } from '../audit';
import { newToken, sha256 } from '../auth/crypto';
import type { ClinicUser } from '../auth/session';
import { clinicDb, db } from '../db';
import type { CredentialStatus } from '../db/clinic-types';
import type { CatalogKind } from '../db/types';
import { UserError } from '../errors';

const STALE = 'Someone else changed this doctor. Reload the page and try again.';

export async function catalog(kind: CatalogKind) {
  return db().selectFrom('catalog_items').select(['id', 'name']).where('kind', '=', kind).where('active', '=', true).orderBy('name').execute();
}

async function choice(kind: CatalogKind, id: string, field: string) {
  const row = await db()
    .selectFrom('catalog_items')
    .select(['id', 'name'])
    .where('kind', '=', kind)
    .where('id', '=', id)
    .where('active', '=', true)
    .executeTakeFirst();
  if (!row) throw new UserError('Choose one from the list', field);
  return row;
}

const sameNumber = (error: unknown): never => {
  if ((error as { constraint?: string }).constraint === 'doctors_council_number_uidx')
    throw new UserError('Another doctor here already has this number', 'councilNumber');
  throw error;
};

export async function listDoctors(user: ClinicUser, opts: { active?: boolean; q?: string } = {}) {
  let query = clinicDb(user.schema)
    .selectFrom('doctors')
    .select(['id', 'display_name', 'registration_number', 'specialization_name', 'contact_number', 'status', 'credential_review_status'])
    .orderBy(sql`lower(display_name)`)
    .limit(200);
  if (opts.active !== undefined) query = query.where('status', '=', opts.active ? 'ACTIVE' : 'INACTIVE');
  const q = opts.q?.trim().toLowerCase();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    query = query.where((eb) =>
      eb.or(
        (['full_name', 'display_name', 'registration_number', 'specialization_name'] as const).map((c) =>
          eb(sql`lower(coalesce(${sql.ref(c)}, ''))`, 'like', like),
        ),
      ),
    );
  }
  return query.execute();
}

export async function getDoctor(user: ClinicUser, id: string) {
  return clinicDb(user.schema).selectFrom('doctors').selectAll().where('id', '=', id).executeTakeFirst();
}

export async function createDoctor(user: ClinicUser, input: z.infer<typeof doctor>): Promise<string> {
  const spec = await choice('specialization', input.specializationId, 'specializationId');
  const qual = await choice('qualification', input.qualificationId, 'qualificationId');
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      // Taking the number first makes two people adding the same doctor wait for each other.
      const seq = await tx
        .updateTable('doctor_reg_seq')
        .set({ value: sql`value + 1` })
        .where('name', '=', 'doctor')
        .returning('value')
        .executeTakeFirstOrThrow();
      if (!input.confirmDuplicate) {
        const same = await tx.selectFrom('doctors').select('id').where(sql`lower(full_name)`, '=', input.fullName.toLowerCase()).executeTakeFirst();
        if (same) throw new UserError('A doctor with this name is already here. Tick the box below if this is a different person.', 'confirmDuplicate');
      }
      const id = randomUUID();
      await tx
        .insertInto('doctors')
        .values({
          id,
          full_name: input.fullName,
          display_name: input.displayName ?? input.fullName,
          council_number: input.councilNumber,
          registration_number: `DOC-${String(seq.value).padStart(6, '0')}`,
          specialization_id: spec.id,
          specialization_name: spec.name,
          qualification_id: qual.id,
          qualification_name: qual.name,
          contact_number: input.contactNumber,
          email: input.email ?? null,
          created_by: user.userId,
          updated_by: user.userId,
        })
        .execute();
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'doctor.created', targetType: 'doctor', targetId: id }, tx);
      return id;
    })
    .catch(sameNumber);
}

/** Says whether the papers must now be checked again. */
export async function updateDoctor(user: ClinicUser, input: z.infer<typeof doctorEdit>): Promise<boolean> {
  const spec = await choice('specialization', input.specializationId, 'specializationId');
  const qual = await choice('qualification', input.qualificationId, 'qualificationId');
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const old = await tx
        .selectFrom('doctors')
        .select(['council_number', 'credential_review_status', 'version'])
        .where('id', '=', input.id)
        .forUpdate()
        .executeTakeFirst();
      if (!old || old.version !== input.version) throw new UserError(STALE);
      // A different number is a different claim, so it must be checked again before it is printed.
      const recheck = old.council_number !== input.councilNumber && old.credential_review_status === 'VERIFIED';
      await tx
        .updateTable('doctors')
        .set({
          full_name: input.fullName,
          display_name: input.displayName ?? input.fullName,
          council_number: input.councilNumber,
          ...(recheck ? { credential_review_status: 'PENDING_REVIEW' as const } : {}),
          specialization_id: spec.id,
          specialization_name: spec.name,
          qualification_id: qual.id,
          qualification_name: qual.name,
          contact_number: input.contactNumber ?? null,
          email: input.email ?? null,
          updated_by: user.userId,
          updated_at: new Date(),
          version: sql`version + 1`,
        })
        .where('id', '=', input.id)
        .execute();
      await audit(
        { actorId: user.userId, tenantId: user.tenantId, action: 'doctor.updated', targetType: 'doctor', targetId: input.id, metadata: { recheck } },
        tx,
      );
      return recheck;
    })
    .catch(sameNumber);
}

/** Future sessions, split into empty ones (safe to cancel) and ones with patients (never cancelled here). */
export async function futureSessions(user: ClinicUser, doctorId: string, within = clinicDb(user.schema)) {
  const rows = await within
    .selectFrom('consultation_sessions as s')
    .select((eb) => [
      's.id',
      's.local_date',
      eb
        .selectFrom('appointments as a')
        .select(sql<number>`count(*)::int`.as('n'))
        .whereRef('a.session_id', '=', 's.id')
        .where('a.status', '=', 'CONFIRMED')
        .as('booked'),
    ])
    .where('s.doctor_id', '=', doctorId)
    .where('s.status', 'in', ['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED'])
    .where('s.end_at', '>', new Date())
    .orderBy('s.start_at')
    .execute();
  return { empty: rows.filter((r) => !r.booked), booked: rows.filter((r) => r.booked) };
}

export async function deactivateDoctor(user: ClinicUser, id: string): Promise<number> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const d = await tx.selectFrom('doctors').select('id').where('id', '=', id).where('status', '=', 'ACTIVE').forUpdate().executeTakeFirst();
      if (!d) throw new UserError('This doctor is already off.');
      // Bookings lock the session row, so holding these stops a booking slipping in.
      await tx
        .selectFrom('consultation_sessions')
        .select('id')
        .where('doctor_id', '=', id)
        .where('end_at', '>', new Date())
        .orderBy('id')
        .forUpdate()
        .execute();
      const { empty, booked } = await futureSessions(user, id, tx);
      if (booked.length) {
        throw new UserError(
          `Patients are booked on ${booked
            .slice(0, 3)
            .map((b) => b.local_date)
            .join(', ')}${booked.length > 3 ? ` and ${booked.length - 3} more` : ''}. Move or cancel those bookings first.`,
        );
      }
      if (empty.length) {
        await tx
          .updateTable('consultation_sessions')
          .set({
            status: 'CANCELLED',
            cancellation_reason: 'Doctor turned off',
            cancelled_at: new Date(),
            cancelled_by: user.userId,
            updated_by: user.userId,
            updated_at: new Date(),
            occurrence_key: null,
            version: sql`version + 1`,
          })
          .where(
            'id',
            'in',
            empty.map((e) => e.id),
          )
          .execute();
      }
      await tx
        .updateTable('schedule_templates')
        .set({ is_active: false, updated_by: user.userId, updated_at: new Date() })
        .where('doctor_id', '=', id)
        .where('is_active', '=', true)
        .execute();
      await tx
        .updateTable('doctors')
        .set({ status: 'INACTIVE', updated_by: user.userId, updated_at: new Date(), version: sql`version + 1` })
        .where('id', '=', id)
        .execute();
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'doctor.deactivated',
          targetType: 'doctor',
          targetId: id,
          metadata: { cancelledSessions: empty.length },
        },
        tx,
      );
      return empty.length;
    });
}

export async function reactivateDoctor(user: ClinicUser, id: string) {
  const done = await clinicDb(user.schema)
    .updateTable('doctors')
    .set({ status: 'ACTIVE', updated_by: user.userId, updated_at: new Date(), version: sql`version + 1` })
    .where('id', '=', id)
    .where('status', '=', 'INACTIVE')
    .executeTakeFirst();
  if (done.numUpdatedRows === 0n) throw new UserError('This doctor is already on.');
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'doctor.reactivated', targetType: 'doctor', targetId: id });
}

export async function reviewCredentials(user: ClinicUser, id: string, status: CredentialStatus) {
  const done = await clinicDb(user.schema)
    .updateTable('doctors')
    .set({ credential_review_status: status, updated_by: user.userId, updated_at: new Date() })
    .where('id', '=', id)
    .executeTakeFirst();
  if (done.numUpdatedRows === 0n) throw new UserError('This doctor could not be found.');
  await audit({
    actorId: user.userId,
    tenantId: user.tenantId,
    action: 'doctor.credentials_reviewed',
    targetType: 'doctor',
    targetId: id,
    metadata: { status },
  });
}

/** The doctor's sign-in account: none yet, invited, or joined. */
export async function doctorAccount(user: ClinicUser, doctorId: string) {
  const link = await clinicDb(user.schema)
    .selectFrom('doctor_user_links')
    .select('user_id')
    .where('doctor_id', '=', doctorId)
    .where('active', '=', true)
    .executeTakeFirst();
  const joined = link
    ? await db()
        .selectFrom('memberships as m')
        .innerJoin('users as u', 'u.id', 'm.user_id')
        .select('u.email')
        .where('m.user_id', '=', link.user_id)
        .where('m.tenant_id', '=', user.tenantId)
        .where('m.active', '=', true)
        .executeTakeFirst()
    : undefined;
  if (joined) return { state: 'joined' as const, email: joined.email };
  const invited = await db()
    .selectFrom('staff_invitations')
    .select('email')
    .where('tenant_id', '=', user.tenantId)
    .where('doctor_id', '=', doctorId)
    .where('accepted_at', 'is', null)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', new Date())
    .executeTakeFirst();
  return invited ? { state: 'invited' as const, email: invited.email } : { state: 'none' as const, email: null };
}

export async function inviteDoctor(user: ClinicUser, doctorId: string, email: string): Promise<string> {
  const d = await getDoctor(user, doctorId);
  if (d?.status !== 'ACTIVE') throw new UserError('Turn this doctor on first.');
  if ((await doctorAccount(user, doctorId)).state === 'joined') throw new UserError('This doctor already has an account.');
  if (await db().selectFrom('users').select('id').where('email', '=', email).executeTakeFirst())
    throw new UserError('This email already has an account. Use a different one.', 'email');
  const token = newToken();
  await db()
    .transaction()
    .execute(async (tx) => {
      await tx
        .updateTable('staff_invitations')
        .set({ revoked_at: new Date() })
        .where('tenant_id', '=', user.tenantId)
        .where((eb) => eb.or([eb('doctor_id', '=', doctorId), eb('email', '=', email)]))
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .execute();
      await tx
        .insertInto('staff_invitations')
        .values({
          token_hash: sha256(token),
          tenant_id: user.tenantId,
          role: 'DOCTOR',
          doctor_id: doctorId,
          email,
          expires_at: new Date(Date.now() + 48 * 3_600_000),
          created_by: user.userId,
        })
        .execute();
    });
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'doctor.invited', targetType: 'doctor', targetId: doctorId });
  return `${process.env.APP_URL}/invite/${token}`;
}
