import 'server-only';
import { randomUUID } from 'node:crypto';
import { type ExpressionBuilder, type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import type { patient } from '@/lib/clinic-validation';
import { maskPhone, phoneDigits, showPhone } from '@/lib/phone';
import { today } from '@/lib/time';
import { audit } from '../audit';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database, db } from '../db';
import type { ContactType } from '../db/clinic-types';
import { UserError } from '../errors';

export const PAGE = 25;
type Input = z.infer<typeof patient>;

/** Doctors see only patients they treat: a live booking with them, or a visit they recorded. A cancelled booking does not count. */
export function visible(user: ClinicUser) {
  return (eb: ExpressionBuilder<Database & { p: Database['patients'] }, 'p'>) =>
    user.role !== 'DOCTOR'
      ? eb.lit(true)
      : eb.exists(
          eb
            .selectFrom('appointments as a')
            .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
            .innerJoin('doctor_user_links as l', 'l.doctor_id', 's.doctor_id')
            .innerJoin('doctors as d', 'd.id', 's.doctor_id')
            .leftJoin('clinical_encounters as e', 'e.appointment_id', 'a.id')
            .select('a.id')
            .whereRef('a.patient_id', '=', 'p.id')
            .where('l.user_id', '=', user.userId)
            .where('l.active', '=', true)
            .where('d.status', '=', 'ACTIVE')
            .where('d.credential_review_status', '<>', 'SUSPENDED')
            .where((e2) => e2.or([e2('a.status', '=', 'CONFIRMED'), e2('e.id', 'is not', null)])),
        );
}

export async function searchPatients(user: ClinicUser, opts: { q?: string; closed?: boolean; page?: number; limit?: number }) {
  let query = clinicDb(user.schema)
    .selectFrom('patients as p')
    .where('p.status', '=', opts.closed ? 'INACTIVE' : 'ACTIVE')
    .where(visible(user));
  const q = opts.q?.trim().toLowerCase();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    const digits = phoneDigits(q);
    query = query.where((eb) =>
      eb.or([
        eb(sql`lower(p.full_name)`, 'like', like),
        eb(sql`lower(coalesce(p.preferred_name, ''))`, 'like', like),
        eb(sql`lower(p.patient_number)`, 'like', like),
        ...digits.map((d) =>
          eb.exists(eb.selectFrom('patient_contacts as c').select('c.id').whereRef('c.patient_id', '=', 'p.id').where('c.normalized_value', 'like', `%${d}%`)),
        ),
      ]),
    );
  }
  const total = (await query.select(sql<number>`count(*)::int`.as('n')).executeTakeFirstOrThrow()).n;
  const page = Math.max(1, opts.page ?? 1);
  const limit = opts.limit ?? PAGE;
  const items = await query
    .select((eb) => [
      'p.id',
      'p.patient_number',
      'p.full_name',
      'p.preferred_name',
      'p.date_of_birth',
      'p.approximate_age_years',
      'p.age_recorded_on',
      'p.sex',
      eb
        .selectFrom('patient_contacts as c')
        .select('c.normalized_value')
        .whereRef('c.patient_id', '=', 'p.id')
        .orderBy('c.is_primary', 'desc')
        .orderBy('c.created_at')
        .limit(1)
        .as('phone'),
    ])
    .orderBy(q ? sql`lower(p.full_name)` : sql`p.created_at desc`)
    .limit(limit)
    .offset((page - 1) * limit)
    .execute();
  return { items, total, page };
}

export async function getPatient(user: ClinicUser, id: string) {
  const p = await clinicDb(user.schema).selectFrom('patients as p').selectAll('p').where('p.id', '=', id).where(visible(user)).executeTakeFirst();
  if (!p) return null;
  const contacts = await clinicDb(user.schema)
    .selectFrom('patient_contacts')
    .selectAll()
    .where('patient_id', '=', id)
    .orderBy('is_primary', 'desc')
    .orderBy('created_at')
    .execute();
  return { ...p, contacts };
}

/** Other people on the same number, usually family. */
export async function relatedPatients(user: ClinicUser, id: string) {
  return clinicDb(user.schema)
    .selectFrom('patients as p')
    .innerJoin('patient_contacts as c', 'c.patient_id', 'p.id')
    .innerJoin('patient_contacts as own', (j) => j.onRef('own.normalized_value', '=', 'c.normalized_value').on('own.patient_id', '=', id))
    .select(['p.id', 'p.full_name', 'p.patient_number', 'p.status', sql<string | null>`max(coalesce(own.relationship, c.relationship))`.as('relationship')])
    .where('p.id', '<>', id)
    .where(visible(user) as never)
    .groupBy(['p.id', 'p.full_name', 'p.patient_number', 'p.status'])
    .orderBy('p.full_name')
    .limit(50)
    .execute();
}

export async function patientHistory(user: ClinicUser, id: string) {
  return db()
    .selectFrom('audit_log as l')
    .leftJoin('users as u', 'u.id', 'l.actor_id')
    .select(['l.id', 'l.action', 'l.created_at', 'u.name', sql<string | null>`l.metadata->>'reason'`.as('reason')])
    .where('l.tenant_id', '=', user.tenantId)
    .where('l.target_type', '=', 'patient')
    .where('l.target_id', '=', id)
    .orderBy('l.id', 'desc')
    .limit(50)
    .execute();
}

function contactsOf(input: Input) {
  const list: { contact_type: ContactType; normalized_value: string; contact_person_name?: string | null; relationship?: string | null }[] = [];
  const kind = (v: string): ContactType => (/^\+947[0124-8]/.test(v) ? 'MOBILE' : 'LANDLINE');
  if (input.phone) list.push({ contact_type: kind(input.phone), normalized_value: input.phone });
  if (input.phone2 && input.phone2 !== input.phone) list.push({ contact_type: kind(input.phone2), normalized_value: input.phone2 });
  if (input.guardianPhone)
    list.push({
      contact_type: 'GUARDIAN_MOBILE',
      normalized_value: input.guardianPhone,
      contact_person_name: input.guardianName,
      relationship: input.guardianRelationship,
    });
  return list.map((c, i) => ({ ...c, display_value: showPhone(c.normalized_value), is_primary: i === 0 }));
}

function birth(input: Input) {
  if (input.dateOfBirth) return { date_of_birth: input.dateOfBirth, approximate_age_years: null, age_recorded_on: null };
  if (input.age !== undefined) return { date_of_birth: null, approximate_age_years: input.age, age_recorded_on: today() };
  return { date_of_birth: null, approximate_age_years: null, age_recorded_on: null };
}

export type Match = { id: string; name: string; number: string; phone: string | null; strong: boolean; closed: boolean };
export class PossibleDuplicate extends Error {
  constructor(readonly matches: Match[]) {
    super('possible duplicate');
  }
}

/** A shared phone alone is never proof of the same person: families share. Same name plus phone or birthday is strong. */
async function findMatches(tx: Kysely<Database>, input: Input): Promise<Match[]> {
  const phones = contactsOf(input).map((c) => c.normalized_value);
  const found = await tx
    .selectFrom('patients as p')
    .leftJoin('patient_contacts as c', 'c.patient_id', 'p.id')
    .select([
      'p.id',
      'p.full_name',
      'p.patient_number',
      'p.status',
      'p.date_of_birth',
      sql<string[]>`array_remove(array_agg(c.normalized_value ORDER BY c.is_primary DESC), NULL)`.as('phones'),
    ])
    .where((eb) =>
      eb.or([
        eb(sql`lower(p.full_name)`, '=', input.fullName.toLowerCase()),
        ...(phones.length ? [eb('p.id', 'in', eb.selectFrom('patient_contacts as x').select('x.patient_id').where('x.normalized_value', 'in', phones))] : []),
      ]),
    )
    .groupBy(['p.id', 'p.full_name', 'p.patient_number', 'p.status', 'p.date_of_birth'])
    .orderBy('p.created_at', 'desc')
    .limit(25)
    .execute();
  return found
    .map((p) => {
      const name = p.full_name.toLowerCase() === input.fullName.toLowerCase();
      const shared = p.phones.some((x) => phones.includes(x));
      const dob = Boolean(input.dateOfBirth && p.date_of_birth === input.dateOfBirth);
      return {
        id: p.id,
        name: p.full_name,
        number: p.patient_number,
        phone: p.phones[0] ? maskPhone(p.phones[0]) : null,
        strong: name && (shared || dob),
        shared,
        closed: p.status === 'INACTIVE',
      };
    })
    .filter((m) => m.strong || m.shared)
    .sort((a, b) => Number(b.strong) - Number(a.strong))
    .slice(0, 10)
    .map(({ shared: _s, ...m }) => m);
}

class SentTwice extends Error {
  constructor(readonly patientId: string) {
    super('sent twice');
  }
}

export async function createPatient(user: ClinicUser, input: Input, key: string): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      // A form sent twice gets the first patient back, without using up a number.
      const sent = () => tx.selectFrom('patient_idempotency').select('patient_id').where('idempotency_key', '=', key).executeTakeFirst();
      const early = await sent();
      if (early) return early.patient_id;
      // Waiting for the number here means two desks registering the same person are checked one after the other.
      const seq = await tx
        .updateTable('patient_reg_seq')
        .set({ value: sql`value + 1` })
        .where('name', '=', 'patient')
        .returning('value')
        .executeTakeFirstOrThrow();
      // The same form may have been saved while this one waited for the number. Throwing undoes the number.
      const seen = await sent();
      if (seen) throw new SentTwice(seen.patient_id);
      if (!input.confirmDifferent) {
        const matches = await findMatches(tx, input);
        if (matches.length) throw new PossibleDuplicate(matches);
      }
      const id = randomUUID();
      await tx
        .insertInto('patients')
        .values({
          id,
          patient_number: `PAT-${String(seq.value).padStart(6, '0')}`,
          full_name: input.fullName,
          preferred_name: input.preferredName,
          ...birth(input),
          sex: input.sex ?? null,
          address: input.address,
          contact_exception_reason: input.noPhoneReason,
          created_by: user.userId,
          updated_by: user.userId,
        })
        .execute();
      const contacts = contactsOf(input);
      if (contacts.length)
        await tx
          .insertInto('patient_contacts')
          .values(contacts.map((c) => ({ id: randomUUID(), patient_id: id, ...c })))
          .execute();
      await tx.insertInto('patient_idempotency').values({ idempotency_key: key, patient_id: id }).execute();
      await audit(
        {
          actorId: user.userId,
          tenantId: user.tenantId,
          action: 'patient.created',
          targetType: 'patient',
          targetId: id,
          metadata: { confirmedDifferent: Boolean(input.confirmDifferent) },
        },
        tx,
      );
      return id;
    })
    .catch((error) => {
      if (error instanceof SentTwice) return error.patientId;
      throw error;
    });
}

export async function updatePatient(user: ClinicUser, id: string, version: number, input: Input) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const old = await tx
        .selectFrom('patients')
        .select(['approximate_age_years', 'age_recorded_on', 'date_of_birth'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      const b = birth(input);
      // Saving the form without touching the age must not restart the clock on it.
      if (old && !b.date_of_birth && !old.date_of_birth && b.approximate_age_years === old.approximate_age_years) b.age_recorded_on = old.age_recorded_on;
      const done = await tx
        .updateTable('patients')
        .set({
          full_name: input.fullName,
          preferred_name: input.preferredName,
          ...b,
          sex: input.sex ?? null,
          address: input.address,
          contact_exception_reason: input.noPhoneReason,
          updated_by: user.userId,
          updated_at: new Date(),
          version: sql`version + 1`,
        })
        .where('id', '=', id)
        .where('version', '=', version)
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new UserError('Someone else changed this patient. Reload the page and try again.');
      // Numbers that did not change keep their record, so earlier messages still point at them.
      const before = await tx.selectFrom('patient_contacts').select(['id', 'contact_type', 'normalized_value']).where('patient_id', '=', id).execute();
      const kept = new Set<string>();
      for (const c of contactsOf(input)) {
        const same = before.find((b) => !kept.has(b.id) && b.contact_type === c.contact_type && b.normalized_value === c.normalized_value);
        if (same) {
          kept.add(same.id);
          await tx
            .updateTable('patient_contacts')
            .set({ ...c, contact_person_name: c.contact_person_name ?? null, relationship: c.relationship ?? null, updated_at: new Date() })
            .where('id', '=', same.id)
            .execute();
        } else
          await tx
            .insertInto('patient_contacts')
            .values({ id: randomUUID(), patient_id: id, ...c })
            .execute();
      }
      const gone = before.filter((b) => !kept.has(b.id)).map((b) => b.id);
      if (gone.length) await tx.deleteFrom('patient_contacts').where('id', 'in', gone).execute();
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'patient.updated', targetType: 'patient', targetId: id }, tx);
    });
}

/** A record with bookings still to come stays open: the desk cancels them first, so nobody arrives to a closed record. */
export async function closePatient(user: ClinicUser, id: string, reason: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const p = await tx.selectFrom('patients').select('status').where('id', '=', id).forUpdate().executeTakeFirst();
      if (p?.status !== 'ACTIVE') return;
      const { n } = await tx
        .selectFrom('appointments as a')
        .innerJoin('consultation_sessions as s', 's.id', 'a.session_id')
        .leftJoin('queue_entries as q', 'q.appointment_id', 'a.id')
        .select(sql<number>`count(*)::int`.as('n'))
        .where('a.patient_id', '=', id)
        .where('a.status', '=', 'CONFIRMED')
        .where('s.status', 'in', ['SCHEDULED', 'OPEN', 'PAUSED', 'DELAYED'])
        .where('s.end_at', '>', new Date())
        .where((eb) => eb.or([eb('q.state', 'is', null), eb('q.state', 'not in', ['COMPLETED', 'NO_SHOW', 'INVALIDATED'])]))
        .executeTakeFirstOrThrow();
      if (n > 0) throw new UserError(`They have ${n} upcoming booking${n === 1 ? '' : 's'}. Cancel ${n === 1 ? 'it' : 'them'} first, then close the record.`);
      await tx
        .updateTable('patients')
        .set({
          status: 'INACTIVE',
          deactivated_at: new Date(),
          deactivated_by: user.userId,
          deactivation_reason: reason,
          updated_by: user.userId,
          updated_at: new Date(),
          version: sql`version + 1`,
        })
        .where('id', '=', id)
        .execute();
      await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'patient.closed', targetType: 'patient', targetId: id, metadata: { reason } }, tx);
    });
}

export async function reopenPatient(user: ClinicUser, id: string) {
  await clinicDb(user.schema)
    .updateTable('patients')
    .set({
      status: 'ACTIVE',
      deactivated_at: null,
      deactivated_by: null,
      deactivation_reason: null,
      updated_by: user.userId,
      updated_at: new Date(),
      version: sql`version + 1`,
    })
    .where('id', '=', id)
    .where('status', '=', 'INACTIVE')
    .execute();
  await audit({ actorId: user.userId, tenantId: user.tenantId, action: 'patient.reopened', targetType: 'patient', targetId: id });
}
