import 'server-only';
import { randomUUID } from 'node:crypto';
import { type Kysely, sql } from 'kysely';
import type { z } from 'zod';
import { type addendum, type Draft, filled, type Medicine, medicineProblem, type prescriptionDraft, type vitals } from '@/lib/clinical-validation';
import type { ClinicUser } from '../auth/session';
import { clinicDb, type Database, db } from '../db';
import { UserError } from '../errors';
import { change, lockEntry, record } from '../queue/queue';
import { announceTurns } from '../sms/outbox';
import { assertNoClash, assertTreats, assertVerified, noteAccess } from './shared';

const STALE = 'These notes were changed somewhere else. Reload the page to see the newest.';
type Doctor = { id: string };

/** Opens the notes for a patient who was called. Opening twice gives the same notes. */
export async function startVisit(user: ClinicUser, doctor: Doctor, appointmentId: string): Promise<string> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const { entry, session } = await lockEntry(tx, { appointmentId });
      if (session.doctor_id !== doctor.id) throw new UserError('This is not your patient.');
      if (!['CALLED', 'IN_SERVICE', 'COMPLETED'].includes(entry.state)) throw new UserError('Call the patient first.');
      if (entry.state === 'CALLED') {
        if (session.status !== 'OPEN') throw new UserError('The session is not open.');
        await change(tx, entry, 'IN_SERVICE', { service_started_at: new Date() });
        await record(tx, user, { sessionId: session.id, type: 'STARTED', entryId: entry.id, appointmentId });
      }
      const seen = await tx.selectFrom('clinical_encounters').select('id').where('appointment_id', '=', appointmentId).executeTakeFirst();
      if (seen) return seen.id;
      const a = await tx.selectFrom('appointments').select('patient_id').where('id', '=', appointmentId).executeTakeFirstOrThrow();
      const id = randomUUID();
      await tx
        .insertInto('clinical_encounters')
        .values({ id, appointment_id: appointmentId, patient_id: a.patient_id, doctor_id: doctor.id, session_id: session.id, created_by: user.userId })
        .execute();
      await noteAccess(tx, user, 'visit.started', 'encounter', id);
      return id;
    });
}

const own = (tx: Kysely<Database>, doctor: Doctor, id: string) =>
  tx.selectFrom('clinical_encounters').selectAll().where('id', '=', id).where('doctor_id', '=', doctor.id);

async function lockOwn(tx: Kysely<Database>, doctor: Doctor, id: string) {
  const e = await own(tx, doctor, id).forUpdate().executeTakeFirst();
  if (!e) throw new UserError('These notes could not be found.');
  return e;
}

export async function itemsOf(tx: Kysely<Database>, prescriptionId: string) {
  return tx.selectFrom('prescription_items').selectAll().where('prescription_id', '=', prescriptionId).orderBy('sort_order').execute();
}

export async function readVisit(user: ClinicUser, doctor: Doctor, id: string) {
  const c = clinicDb(user.schema);
  const e = await own(c, doctor, id).executeTakeFirst();
  if (!e) return null;
  const [readings, later, prescriptions, queue] = await Promise.all([
    c.selectFrom('encounter_vitals').selectAll().where('encounter_id', '=', id).orderBy('recorded_at', 'desc').execute(),
    c.selectFrom('clinical_addenda').selectAll().where('encounter_id', '=', id).orderBy('created_at').execute(),
    c.selectFrom('prescriptions').selectAll().where('encounter_id', '=', id).orderBy('created_at').execute(),
    c.selectFrom('queue_entries').select(['state', 'queue_number']).where('appointment_id', '=', e.appointment_id).executeTakeFirst(),
  ]);
  const withItems = await Promise.all(prescriptions.map(async (p) => ({ ...p, items: await itemsOf(c, p.id) })));
  await noteAccess(c, user, 'visit.read', 'encounter', id);
  return {
    ...e,
    readings,
    later,
    draftRx: withItems.find((p) => p.status === 'DRAFT') ?? null,
    signedRx: withItems.find((p) => p.status === 'SIGNED') ?? null,
    oldRx: withItems.filter((p) => p.status === 'VOIDED' || p.status === 'SUPERSEDED'),
    queue,
  };
}
export type Visit = NonNullable<Awaited<ReturnType<typeof readVisit>>>;

async function writeItems(tx: Kysely<Database>, prescriptionId: string, list: Medicine[]) {
  await tx.deleteFrom('prescription_items').where('prescription_id', '=', prescriptionId).execute();
  const rows = list.filter(filled);
  if (!rows.length) return;
  await tx
    .insertInto('prescription_items')
    .values(
      rows.map((m, i) => ({
        id: randomUUID(),
        prescription_id: prescriptionId,
        sort_order: i + 1,
        medicine_name: m.name ?? '',
        strength: m.strength,
        dosage_form: m.form,
        dose: m.dose ?? '',
        route: m.route,
        frequency: m.frequency ?? '',
        duration: m.duration,
        quantity: m.quantity,
        instructions: m.instructions,
      })),
    )
    .execute();
}

async function putDraftRx(
  tx: Kysely<Database>,
  user: ClinicUser,
  e: { id: string; patient_id: string; doctor_id: string },
  medicines: Medicine[],
  advice: string | null,
): Promise<string | null> {
  const now = await tx.selectFrom('prescriptions').select('id').where('encounter_id', '=', e.id).where('status', '=', 'DRAFT').forUpdate().executeTakeFirst();
  if (!now && !medicines.some(filled) && !advice) return null;
  const id = now?.id ?? randomUUID();
  if (now)
    await tx
      .updateTable('prescriptions')
      .set({ clinical_instructions: advice, updated_at: new Date(), version: sql`version + 1` })
      .where('id', '=', id)
      .execute();
  else
    await tx
      .insertInto('prescriptions')
      .values({ id, encounter_id: e.id, patient_id: e.patient_id, doctor_id: e.doctor_id, clinical_instructions: advice, created_by: user.userId })
      .execute();
  await writeItems(tx, id, medicines);
  return id;
}

async function writeDraft(tx: Kysely<Database>, user: ClinicUser, doctor: Doctor, input: Draft) {
  const e = await lockOwn(tx, doctor, input.id);
  if (e.status !== 'DRAFT') throw new UserError('These notes are signed and cannot be changed. Add a later note instead.');
  if (e.version !== input.version) throw new UserError(STALE);
  const { version } = await tx
    .updateTable('clinical_encounters')
    .set({
      chief_complaint: input.complaint,
      history_present_illness: input.history,
      examination_findings: input.examination,
      assessment: input.assessment,
      treatment_plan: input.plan,
      follow_up_instructions: input.followUp,
      updated_by: user.userId,
      updated_at: new Date(),
      version: sql`version + 1`,
    })
    .where('id', '=', input.id)
    .returning('version')
    .executeTakeFirstOrThrow();
  const rx = await putDraftRx(tx, user, e, input.medicines, input.advice);
  return { e, rx, version };
}

export async function saveVisit(user: ClinicUser, doctor: Doctor, input: Draft): Promise<number> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => (await writeDraft(tx, user, doctor, input)).version);
}

async function signRx(tx: Kysely<Database>, user: ClinicUser, encounterId: string, rxId: string) {
  // The earlier one ends at the same instant the new one begins.
  await tx
    .updateTable('prescriptions')
    .set({ status: 'SUPERSEDED', updated_at: new Date() })
    .where('encounter_id', '=', encounterId)
    .where('status', '=', 'SIGNED')
    .execute();
  await tx
    .updateTable('prescriptions')
    .set({ status: 'SIGNED', signed_by: user.userId, signed_at: new Date(), updated_at: new Date(), version: sql`version + 1` })
    .where('id', '=', rxId)
    .execute();
  await noteAccess(tx, user, 'prescription.signed', 'prescription', rxId);
}

/** Signs the notes and prescription together and ends the turn. All of it happens, or none. */
export async function signVisit(user: ClinicUser, doctor: Doctor, input: Draft): Promise<{ sessionId: string }> {
  const at = await clinicDb(user.schema)
    .selectFrom('clinical_encounters')
    .select('appointment_id')
    .where('id', '=', input.id)
    .where('doctor_id', '=', doctor.id)
    .executeTakeFirst();
  if (!at) throw new UserError('These notes could not be found.');
  const done = await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      // Queue first, then notes: the same order as starting a visit.
      const { entry, session } = await lockEntry(tx, { appointmentId: at.appointment_id });
      await assertVerified(tx, doctor.id);
      if (!input.complaint && !input.assessment && !input.examination) throw new UserError('Write what is wrong, or what you found, before signing.');
      const problem = medicineProblem(input.medicines);
      if (problem) throw new UserError(problem);
      const { rx, e } = await writeDraft(tx, user, doctor, input);
      await assertNoClash(tx, user, e.patient_id, input.medicines, input.allergyChecked, input.id);
      await tx
        .updateTable('clinical_encounters')
        .set({ status: 'SIGNED', signed_by: user.userId, signed_at: new Date(), updated_at: new Date() })
        .where('id', '=', input.id)
        .execute();
      if (rx) {
        if (input.medicines.some(filled)) await signRx(tx, user, input.id, rx);
        else if (!input.advice) await tx.deleteFrom('prescriptions').where('id', '=', rx).execute();
        else throw new UserError('Add a medicine, or move the advice into the plan.');
      }
      await noteAccess(tx, user, 'visit.signed', 'encounter', input.id);
      if (entry.state === 'IN_SERVICE') {
        await change(tx, entry, 'COMPLETED', { finished_at: new Date() });
        await record(tx, user, { sessionId: session.id, type: 'FINISHED', entryId: entry.id, appointmentId: at.appointment_id });
      }
      return { sessionId: session.id };
    });
  await announceTurns(user, done.sessionId).catch((error) => console.error('Turn messages failed', error instanceof Error ? error.message : error));
  return done;
}

export async function addReadings(user: ClinicUser, doctor: Doctor, v: z.infer<typeof vitals>) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const e = await lockOwn(tx, doctor, v.id);
      if (e.status !== 'DRAFT') throw new UserError('These notes are signed. Readings can no longer be added.');
      await tx
        .insertInto('encounter_vitals')
        .values({
          id: randomUUID(),
          encounter_id: v.id,
          systolic_mmhg: v.systolic,
          diastolic_mmhg: v.diastolic,
          pulse_bpm: v.pulse,
          temperature_c: v.temperature,
          weight_kg: v.weight,
          height_cm: v.height,
          spo2_percent: v.oxygen,
          respiratory_rate: v.breathing,
          recorded_by: user.userId,
        })
        .execute();
    });
}

export async function addLaterNote(user: ClinicUser, doctor: Doctor, input: z.infer<typeof addendum>) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await assertVerified(tx, doctor.id);
      const e = await lockOwn(tx, doctor, input.id);
      if (e.status !== 'SIGNED') throw new UserError('Sign the notes first.');
      await tx
        .insertInto('clinical_addenda')
        .values({ id: randomUUID(), encounter_id: input.id, body: input.body, reason: input.reason, author_id: user.userId })
        .execute();
      await noteAccess(tx, user, 'visit.later_note', 'encounter', input.id);
    });
}

// After the notes are signed, a prescription can still be added, replaced or cancelled.

export async function openPrescription(user: ClinicUser, doctor: Doctor, encounterId: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      const e = await lockOwn(tx, doctor, encounterId);
      if (e.status !== 'SIGNED') throw new UserError('Add medicines in the notes above.');
      if (await tx.selectFrom('prescriptions').select('id').where('encounter_id', '=', encounterId).where('status', '=', 'DRAFT').executeTakeFirst()) return;
      const old = await tx.selectFrom('prescriptions').selectAll().where('encounter_id', '=', encounterId).where('status', '=', 'SIGNED').executeTakeFirst();
      const id = randomUUID();
      await tx
        .insertInto('prescriptions')
        .values({
          id,
          encounter_id: encounterId,
          patient_id: e.patient_id,
          doctor_id: doctor.id,
          clinical_instructions: old?.clinical_instructions ?? null,
          supersedes_id: old?.id ?? null,
          created_by: user.userId,
        })
        .execute();
      if (old) {
        const items = await itemsOf(tx, old.id);
        await tx
          .insertInto('prescription_items')
          .values(items.map((i) => ({ ...i, id: randomUUID(), prescription_id: id })))
          .execute();
      }
      await noteAccess(tx, user, old ? 'prescription.change_started' : 'prescription.added', 'prescription', id);
    });
}

export async function savePrescription(user: ClinicUser, doctor: Doctor, input: z.infer<typeof prescriptionDraft>, sign: boolean): Promise<number> {
  return clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      if (sign) await assertVerified(tx, doctor.id);
      const found = await tx
        .selectFrom('prescriptions')
        .select('encounter_id')
        .where('id', '=', input.id)
        .where('doctor_id', '=', doctor.id)
        .executeTakeFirst();
      if (!found) throw new UserError('This prescription could not be found.');
      const e = await lockOwn(tx, doctor, found.encounter_id);
      if (e.status !== 'SIGNED') throw new UserError('Add medicines in the notes above.');
      const rx = await tx.selectFrom('prescriptions').select(['status', 'version']).where('id', '=', input.id).forUpdate().executeTakeFirstOrThrow();
      if (rx.status !== 'DRAFT') throw new UserError('This prescription is already signed.');
      if (rx.version !== input.version) throw new UserError(STALE);
      await tx
        .updateTable('prescriptions')
        .set({ clinical_instructions: input.advice, updated_at: new Date(), version: sql`version + 1` })
        .where('id', '=', input.id)
        .execute();
      await writeItems(tx, input.id, input.medicines);
      if (sign) {
        if (!input.medicines.some(filled)) throw new UserError('Add at least one medicine.');
        const problem = medicineProblem(input.medicines);
        if (problem) throw new UserError(problem);
        await assertNoClash(tx, user, e.patient_id, input.medicines, input.allergyChecked, found.encounter_id);
        await signRx(tx, user, found.encounter_id, input.id);
      }
      return rx.version + 1;
    });
}

export async function dropDraft(user: ClinicUser, doctor: Doctor, prescriptionId: string) {
  const done = await clinicDb(user.schema)
    .deleteFrom('prescriptions')
    .where('id', '=', prescriptionId)
    .where('doctor_id', '=', doctor.id)
    .where('status', '=', 'DRAFT')
    .executeTakeFirst();
  if (done.numDeletedRows === 0n) throw new UserError('This draft is already gone.');
}

export async function voidPrescription(user: ClinicUser, doctor: Doctor, id: string, reason: string) {
  await clinicDb(user.schema)
    .transaction()
    .execute(async (tx) => {
      await assertVerified(tx, doctor.id);
      const done = await tx
        .updateTable('prescriptions')
        .set({ status: 'VOIDED', void_reason: reason, updated_at: new Date() })
        .where('id', '=', id)
        .where('doctor_id', '=', doctor.id)
        .where('status', '=', 'SIGNED')
        .executeTakeFirst();
      if (done.numUpdatedRows === 0n) throw new UserError('Only a signed prescription can be cancelled.');
      await noteAccess(tx, user, 'prescription.voided', 'prescription', id, { reason });
    });
}

/** Own notes that were never signed. */
export async function unsigned(user: ClinicUser, doctor: Doctor) {
  return clinicDb(user.schema)
    .selectFrom('clinical_encounters as e')
    .innerJoin('patients as p', 'p.id', 'e.patient_id')
    .innerJoin('consultation_sessions as s', 's.id', 'e.session_id')
    .select(['e.id', 'p.full_name', 's.local_date'])
    .where('e.doctor_id', '=', doctor.id)
    .where('e.status', '=', 'DRAFT')
    .orderBy('s.local_date', 'desc')
    .limit(20)
    .execute();
}

/** Names used before in this clinic, to save typing. */
export async function medicineNames(user: ClinicUser, doctor: Doctor): Promise<string[]> {
  const rows = await clinicDb(user.schema)
    .selectFrom('prescription_items as i')
    .innerJoin('prescriptions as p', 'p.id', 'i.prescription_id')
    .select(['i.medicine_name'])
    .where('p.doctor_id', '=', doctor.id)
    .where('p.status', 'in', ['SIGNED', 'SUPERSEDED'])
    .groupBy('i.medicine_name')
    .orderBy(sql`count(*)`, 'desc')
    .limit(150)
    .execute();
  return rows.map((r) => r.medicine_name);
}

/** For printing and for the cashier: the prescriber sees every state, others only signed ones of patients they may see. */
export async function readPrescription(user: ClinicUser, doctor: Doctor | null, id: string) {
  const c = clinicDb(user.schema);
  const rx = await c
    .selectFrom('prescriptions as r')
    .innerJoin('patients as p', 'p.id', 'r.patient_id')
    .innerJoin('doctors as d', 'd.id', 'r.doctor_id')
    .selectAll('r')
    .select([
      'p.full_name',
      'p.patient_number',
      'p.date_of_birth',
      'p.approximate_age_years',
      'p.age_recorded_on',
      'p.sex',
      'd.display_name',
      'd.qualification_name',
      'd.specialization_name',
      sql<string | null>`CASE WHEN d.credential_review_status = 'VERIFIED' THEN d.council_number END`.as('council_number'),
    ])
    .where('r.id', '=', id)
    .executeTakeFirst();
  if (!rx) return null;
  const mine = doctor !== null && rx.doctor_id === doctor.id;
  if (user.role === 'RECEPTIONIST' || (user.role === 'DOCTOR' && !doctor)) return null;
  if (!mine && rx.status !== 'SIGNED') return null;
  if (!mine && user.role === 'DOCTOR') {
    try {
      await assertTreats(c, user, rx.patient_id);
    } catch {
      return null;
    }
  }
  const clinic = await c.selectFrom('billing_settings').select(['display_name', 'address', 'contact']).executeTakeFirst();
  await noteAccess(c, user, 'prescription.read', 'prescription', id);
  return {
    ...rx,
    items: await itemsOf(c, id),
    clinic: { name: clinic?.display_name || user.clinicName, address: clinic?.address ?? '', contact: clinic?.contact ?? '' },
  };
}

const people = async (ids: (string | null)[]) => {
  const list = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!list.length) return new Map<string, string>();
  const rows = await db().selectFrom('users').select(['id', 'name']).where('id', 'in', list).execute();
  return new Map(rows.map((r) => [r.id, r.name]));
};

/** Signed visits, newest first. A doctor sees them only for patients they treat. */
export async function patientVisits(user: ClinicUser, patientId: string, limit = 50) {
  if (user.role !== 'DOCTOR' && user.role !== 'MANAGER') return [];
  const c = clinicDb(user.schema);
  await assertTreats(c, user, patientId);
  const visits = await c
    .selectFrom('clinical_encounters as e')
    .innerJoin('doctors as d', 'd.id', 'e.doctor_id')
    .innerJoin('consultation_sessions as s', 's.id', 'e.session_id')
    .selectAll('e')
    .select(['d.display_name', 'd.specialization_name', 's.local_date'])
    .where('e.patient_id', '=', patientId)
    .where('e.status', '=', 'SIGNED')
    .orderBy('s.local_date', 'desc')
    .orderBy('s.start_at', 'desc')
    .limit(limit)
    .execute();
  if (!visits.length) return [];
  const ids = visits.map((v) => v.id);
  const [readings, later, rx] = await Promise.all([
    c.selectFrom('encounter_vitals').selectAll().where('encounter_id', 'in', ids).orderBy('recorded_at', 'desc').execute(),
    c.selectFrom('clinical_addenda').selectAll().where('encounter_id', 'in', ids).orderBy('created_at').execute(),
    c.selectFrom('prescriptions').selectAll().where('encounter_id', 'in', ids).where('status', '=', 'SIGNED').execute(),
  ]);
  const items = rx.length
    ? await c
        .selectFrom('prescription_items')
        .selectAll()
        .where(
          'prescription_id',
          'in',
          rx.map((r) => r.id),
        )
        .orderBy('sort_order')
        .execute()
    : [];
  const names = await people(later.map((l) => l.author_id));
  await noteAccess(c, user, 'history.read', 'patient', patientId);
  return visits.map((v) => {
    const r = rx.find((x) => x.encounter_id === v.id);
    return {
      ...v,
      reading: readings.find((x) => x.encounter_id === v.id) ?? null,
      later: later.filter((l) => l.encounter_id === v.id).map((l) => ({ ...l, author: names.get(l.author_id) ?? '' })),
      rx: r ? { ...r, items: items.filter((i) => i.prescription_id === r.id) } : null,
    };
  });
}
export type PastVisit = Awaited<ReturnType<typeof patientVisits>>[number];

/** For reception: when they came and to whom, nothing medical. */
export async function visitDates(user: ClinicUser, patientId: string) {
  return clinicDb(user.schema)
    .selectFrom('queue_entries as q')
    .innerJoin('appointments as a', 'a.id', 'q.appointment_id')
    .innerJoin('consultation_sessions as s', 's.id', 'q.session_id')
    .innerJoin('doctors as d', 'd.id', 's.doctor_id')
    .select(['a.id', 's.local_date', 'd.display_name'])
    .where('a.patient_id', '=', patientId)
    .where('q.state', '=', 'COMPLETED')
    .orderBy('s.local_date', 'desc')
    .limit(50)
    .execute();
}
