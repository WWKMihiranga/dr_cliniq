import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { doctor as doctorRule, patient as patientRule } from '@/lib/clinic-validation';
import { type Draft, draft, type Medicine, medicine, vitals } from '@/lib/clinical-validation';
import { today } from '@/lib/time';
import type { ClinicUser } from '@/server/auth/session';
import { ownDoctor } from '@/server/clinic/access';
import { cancelBooking, createBooking } from '@/server/clinic/bookings';
import { catalog, createDoctor, reviewCredentials } from '@/server/clinic/doctors';
import { createPatient } from '@/server/clinic/patients';
import { addAllergy, addLongTermNote, allergies, confirmNoAllergies, longTermNotes, removeAllergy } from '@/server/clinical/background';
import {
  addLaterNote,
  addReadings,
  dropDraft,
  openPrescription,
  patientVisits,
  readPrescription,
  readVisit,
  savePrescription,
  saveVisit,
  signVisit,
  startVisit,
  visitDates,
  voidPrescription,
} from '@/server/clinical/visits';
import { clinicDb, db } from '@/server/db';
import { UserError } from '@/server/errors';
import { approveRegistration } from '@/server/platform/clinics';
import { assertMayRun } from '@/server/queue/access';
import { callNext, checkIn, moveEntry, moveSession } from '@/server/queue/queue';

const run = randomUUID().slice(0, 8);
let a: ClinicUser;
let b: ClinicUser;
let adminId = '';
let n = 1000 + Math.floor(Math.random() * 8000);
type Doc = { user: ClinicUser; id: string };
let d1: Doc;
let d2: Doc;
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
const med = (name: string | null, extra: Partial<Medicine> = {}) => medicine.parse({ name, dose: '1', frequency: 'Once a day', ...extra });
const notes = (id: string, version: number, extra: Partial<Draft> = {}): Draft => draft.parse({ id, version, complaint: 'Cough', medicines: [], ...extra });

/** A called patient of this doctor, with notes open. */
async function visit(d: Doc, u = a) {
  const s = await ses(u, d.id);
  const p = await pat(u);
  const booking = await createBooking(u, { patientId: p, sessionId: s, source: 'PHONE', notes: null, key: randomUUID() });
  await checkIn(u, booking);
  await moveSession(u, s, 'open');
  await callNext(u, s);
  const id = await startVisit(d.user, d, booking);
  // A doctor has one session at a time, so make room for the next test.
  const free = () =>
    clinicDb(u.schema)
      .updateTable('consultation_sessions')
      .set({
        start_at: sql`now() - interval '400 days' - (random() * interval '300 days')` as never,
        end_at: sql`now() + interval '1 hour'` as never,
        status: 'CANCELLED',
      })
      .where('id', '=', s)
      .execute();
  return { id, s, p, booking, free };
}
const q = async (booking: string) =>
  (await clinicDb(a.schema).selectFrom('queue_entries').select('state').where('appointment_id', '=', booking).executeTakeFirstOrThrow()).state;

beforeAll(async () => {
  process.env.APP_URL = 'http://localhost:3000';
  const u = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `c_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  adminId = u.id;
  [a, b] = [await clinic('Ca'), await clinic('Cb')];
});
beforeEach(async () => {
  [d1, d2] = [await doc(a), await doc(a)];
});

describe('a visit', () => {
  it('opens once, only for the doctor’s own called patient', async () => {
    const s = await ses(a, d1.id);
    const p = await pat(a);
    const booking = await createBooking(a, { patientId: p, sessionId: s, source: 'PHONE', notes: null, key: randomUUID() });
    await expect(startVisit(d1.user, d1, booking)).rejects.toThrow('Call the patient first');
    await checkIn(a, booking);
    await moveSession(a, s, 'open');
    await callNext(a, s);
    await expect(startVisit(d2.user, d2, booking)).rejects.toThrow('not your patient');
    const r = await Promise.all([startVisit(d1.user, d1, booking), startVisit(d1.user, d1, booking)]);
    expect(r[0]).toBe(r[1]);
    expect(await q(booking)).toBe('IN_SERVICE');
  });
  it('saves as typed, keeps unfinished medicines, and refuses to overwrite newer notes', async () => {
    const v = await visit(d1);
    const v2 = await saveVisit(d1.user, d1, notes(v.id, 1, { medicines: [med('Half done', { dose: null, frequency: null })] }));
    expect(v2).toBe(2);
    await expect(saveVisit(d1.user, d1, notes(v.id, 1, { complaint: 'older tab' }))).rejects.toThrow('changed somewhere else');
    const read = (await readVisit(d1.user, d1, v.id))!;
    expect(read.chief_complaint).toBe('Cough');
    expect(read.draftRx!.items.map((i) => i.medicine_name)).toEqual(['Half done']);
    expect(await readVisit(d2.user, d2, v.id)).toBeNull();
    await expect(saveVisit(d2.user, d2, notes(v.id, 2))).rejects.toThrow('could not be found');
    const r = await Promise.allSettled([
      saveVisit(d1.user, d1, notes(v.id, 2, { complaint: 'x' })),
      saveVisit(d1.user, d1, notes(v.id, 2, { complaint: 'y' })),
    ]);
    expect(failed(r)).toHaveLength(1);
  });
  it('is signed whole: notes, prescription and queue together', async () => {
    const v = await visit(d1);
    await expect(signVisit(d1.user, d1, notes(v.id, 1, { complaint: null }))).rejects.toThrow('Write what is wrong');
    await expect(signVisit(d1.user, d1, notes(v.id, 1, { medicines: [med('Paracetamol', { dose: null })] }))).rejects.toThrow(
      'Medicine 1 (Paracetamol) needs a dose',
    );
    expect(await q(v.booking)).toBe('IN_SERVICE');
    expect((await readVisit(d1.user, d1, v.id))!.draftRx).toBeNull();
    const r = await Promise.allSettled([1, 2].map(() => signVisit(d1.user, d1, notes(v.id, 1, { medicines: [med('Paracetamol'), medicine.parse({})] }))));
    expect(failed(r)).toHaveLength(1);
    const read = (await readVisit(d1.user, d1, v.id))!;
    expect([read.status, read.signedRx!.items.length, await q(v.booking)]).toEqual(['SIGNED', 1, 'COMPLETED']);
    await expect(saveVisit(d1.user, d1, notes(v.id, read.version))).rejects.toThrow('signed');
  });
  it('needs a doctor whose papers were checked, at the moment of signing', async () => {
    const fresh = await doc(a, false);
    const v = await visit(fresh);
    await saveVisit(fresh.user, fresh, notes(v.id, 1));
    await expect(signVisit(fresh.user, fresh, notes(v.id, 2))).rejects.toThrow('check your papers');
    expect((await readVisit(fresh.user, fresh, v.id))!.status).toBe('DRAFT');
    await reviewCredentials(a, fresh.id, 'SUSPENDED');
    expect(await ownDoctor({ ...fresh.user })).toBeNull();
  });
  it('checks readings', async () => {
    const ok = (x: object) => vitals.safeParse({ id: randomUUID(), ...x }).success;
    expect(ok({ systolic: '120', diastolic: '80', temperature: '36.8' })).toBe(true);
    for (const bad of [{}, { systolic: '120' }, { systolic: '80', diastolic: '120' }, { temperature: '98.6' }, { oxygen: '101' }, { pulse: 'abc' }])
      expect(ok(bad), JSON.stringify(bad)).toBe(false);
    const v = await visit(d1);
    await addReadings(d1.user, d1, vitals.parse({ id: v.id, systolic: '148', diastolic: '92', temperature: '36.8' }));
    expect((await readVisit(d1.user, d1, v.id))!.readings).toHaveLength(1);
    await signVisit(d1.user, d1, notes(v.id, 1));
    await expect(addReadings(d1.user, d1, vitals.parse({ id: v.id, pulse: '70' }))).rejects.toThrow('signed');
  });
  it('can have later notes after signing, never edits', async () => {
    const v = await visit(d1);
    await expect(addLaterNote(d1.user, d1, { id: v.id, body: 'Result normal', reason: 'Lab' })).rejects.toThrow('Sign the notes first');
    await signVisit(d1.user, d1, notes(v.id, 1));
    await addLaterNote(d1.user, d1, { id: v.id, body: 'Result normal', reason: 'Lab' });
    await expect(addLaterNote(d2.user, d2, { id: v.id, body: 'Not mine', reason: 'Try' })).rejects.toBeInstanceOf(UserError);
    expect((await readVisit(d1.user, d1, v.id))!.later).toHaveLength(1);
  });
});

describe('the database itself', () => {
  it('refuses to change or delete anything signed, or the access history', async () => {
    const v = await visit(d1);
    await addReadings(d1.user, d1, vitals.parse({ id: v.id, pulse: '70' }));
    await signVisit(d1.user, d1, notes(v.id, 1, { medicines: [med('Paracetamol')] }));
    await addLaterNote(d1.user, d1, { id: v.id, body: 'Later', reason: 'Lab' });
    const rx = (await readVisit(d1.user, d1, v.id))!.signedRx!;
    const c = clinicDb(a.schema);
    const tries: (() => Promise<unknown>)[] = [
      () => c.updateTable('clinical_encounters').set({ assessment: 'changed' }).where('id', '=', v.id).execute(),
      () => c.updateTable('clinical_encounters').set({ status: 'DRAFT' }).where('id', '=', v.id).execute(),
      () => c.deleteFrom('clinical_encounters').where('id', '=', v.id).execute(),
      () => c.updateTable('prescriptions').set({ clinical_instructions: 'changed' }).where('id', '=', rx.id).execute(),
      () => c.updateTable('prescriptions').set({ status: 'DRAFT' }).where('id', '=', rx.id).execute(),
      () => c.updateTable('prescriptions').set({ status: 'VOIDED', clinical_instructions: 'x' }).where('id', '=', rx.id).execute(),
      () => c.deleteFrom('prescriptions').where('id', '=', rx.id).execute(),
      () => c.updateTable('prescription_items').set({ dose: '99' }).where('prescription_id', '=', rx.id).execute(),
      () => c.deleteFrom('prescription_items').where('prescription_id', '=', rx.id).execute(),
      () =>
        c
          .insertInto('prescription_items')
          .values({ id: randomUUID(), prescription_id: rx.id, sort_order: 9, medicine_name: 'x', dose: '1', frequency: '1' })
          .execute(),
      () => c.insertInto('encounter_vitals').values({ id: randomUUID(), encounter_id: v.id, pulse_bpm: 99, recorded_by: a.userId }).execute(),
      () => c.deleteFrom('encounter_vitals').where('encounter_id', '=', v.id).execute(),
      () => c.deleteFrom('clinical_addenda').where('encounter_id', '=', v.id).execute(),
      () => c.deleteFrom('clinical_audit_events').execute(),
      () => c.updateTable('clinical_audit_events').set({ action: 'x' }).execute(),
    ];
    for (const [i, t] of tries.entries()) await expect(t(), `attempt ${i}`).rejects.toThrow(/cannot be changed|permission denied/);
    await voidPrescription(d1.user, d1, rx.id, 'Wrong medicine');
    await expect(c.updateTable('prescriptions').set({ status: 'SIGNED' }).where('id', '=', rx.id).execute()).rejects.toThrow('cannot be changed');
  });
});

describe('prescriptions', () => {
  it('stay valid until the replacement is signed', async () => {
    const v = await visit(d1);
    await signVisit(d1.user, d1, notes(v.id, 1, { medicines: [med('Old one')], advice: 'Drink water' }));
    const old = (await readVisit(d1.user, d1, v.id))!.signedRx!;
    await Promise.all([openPrescription(d1.user, d1, v.id), openPrescription(d1.user, d1, v.id)].map((p) => p.catch(() => {})));
    let read = (await readVisit(d1.user, d1, v.id))!;
    expect([read.signedRx!.id, read.draftRx!.items[0]!.medicine_name, read.draftRx!.clinical_instructions]).toEqual([old.id, 'Old one', 'Drink water']);
    const draftId = read.draftRx!.id;
    await expect(savePrescription(d2.user, d2, { id: draftId, version: 1, advice: null, medicines: [] }, false)).rejects.toThrow('could not be found');
    await expect(savePrescription(d1.user, d1, { id: draftId, version: 1, advice: null, medicines: [] }, true)).rejects.toThrow('at least one');
    await dropDraft(d1.user, d1, draftId);
    expect((await readVisit(d1.user, d1, v.id))!.signedRx!.id).toBe(old.id);
    await openPrescription(d1.user, d1, v.id);
    read = (await readVisit(d1.user, d1, v.id))!;
    await savePrescription(d1.user, d1, { id: read.draftRx!.id, version: read.draftRx!.version, advice: null, medicines: [med('New one')] }, true);
    read = (await readVisit(d1.user, d1, v.id))!;
    expect([read.signedRx!.items[0]!.medicine_name, read.oldRx.map((o) => o.status), read.signedRx!.supersedes_id]).toEqual([
      'New one',
      ['SUPERSEDED'],
      old.id,
    ]);
  });
  it('can be read by the right people only', async () => {
    const v = await visit(d1);
    await saveVisit(d1.user, d1, notes(v.id, 1, { medicines: [med('Paracetamol')] }));
    const draftRx = (await readVisit(d1.user, d1, v.id))!.draftRx!;
    expect(await readPrescription(d1.user, d1, draftRx.id)).not.toBeNull();
    for (const u of [a, as(a, 'CASHIER'), as(a, 'RECEPTIONIST')]) expect(await readPrescription(u, null, draftRx.id)).toBeNull();
    await signVisit(d1.user, d1, notes(v.id, 2, { medicines: [med('Paracetamol')] }));
    const id = (await readVisit(d1.user, d1, v.id))!.signedRx!.id;
    expect((await readPrescription(a, null, id))!.items).toHaveLength(1);
    expect(await readPrescription(as(a, 'CASHIER'), null, id)).not.toBeNull();
    expect(await readPrescription(as(a, 'RECEPTIONIST'), null, id)).toBeNull();
    expect(await readPrescription(d2.user, d2, id)).toBeNull();
    expect(await readPrescription(d1.user, null, id)).toBeNull();
    expect(await readPrescription(b, null, id)).toBeNull();
    await voidPrescription(d1.user, d1, id, 'Wrong');
    expect(await readPrescription(as(a, 'CASHIER'), null, id)).toBeNull();
    expect((await readPrescription(d1.user, d1, id))!.status).toBe('VOIDED');
  });
});

describe('who sees the history', () => {
  it('follows the role and the treating doctor', async () => {
    const v = await visit(d1);
    await signVisit(d1.user, d1, notes(v.id, 1, { assessment: 'Private finding' }));
    expect(await patientVisits(a, v.p)).toHaveLength(1);
    expect(await patientVisits(d1.user, v.p)).toHaveLength(1);
    await expect(patientVisits(d2.user, v.p)).rejects.toThrow('could not be found');
    for (const role of ['RECEPTIONIST', 'CASHIER'] as const) {
      expect(await patientVisits(as(a, role), v.p)).toEqual([]);
      expect(await longTermNotes(as(a, role), v.p)).toEqual([]);
    }
    expect(JSON.stringify(await visitDates(as(a, 'RECEPTIONIST'), v.p))).not.toContain('Private');
    expect(await visitDates(as(a, 'RECEPTIONIST'), v.p)).toHaveLength(1);
    await v.free();
    const s2 = await ses(a, d2.id);
    const booking = await createBooking(a, { patientId: v.p, sessionId: s2, source: 'PHONE', notes: null, key: randomUUID() });
    expect(await patientVisits(d2.user, v.p)).toHaveLength(1);
    await cancelBooking(a, booking, 'not coming');
    await expect(patientVisits(d2.user, v.p)).rejects.toThrow('could not be found');
    const log = await clinicDb(a.schema)
      .selectFrom('clinical_audit_events')
      .select(['action', 'actor_id'])
      .where('entity_id', '=', v.p)
      .where('action', '=', 'history.read')
      .execute();
    expect(log.map((l) => l.actor_id)).toEqual(expect.arrayContaining([a.userId, d1.user.userId, d2.user.userId]));
  });
  it('never shows a draft to anyone else', async () => {
    const v = await visit(d1);
    await saveVisit(d1.user, d1, notes(v.id, 1));
    expect(await patientVisits(a, v.p)).toEqual([]);
  });
});

describe('a medicine that may clash with an allergy', () => {
  it('is not signed until the doctor says they checked, and that choice is kept', async () => {
    const v = await visit(d1);
    await addAllergy(d1.user, { patientId: v.p, substance: 'Penicillin', reaction: 'Swelling', severity: 'SEVERE', source: null });
    const draftNotes = notes(v.id, 1, { medicines: [med('Amoxicillin 500 mg')] });
    await expect(signVisit(d1.user, d1, draftNotes)).rejects.toMatchObject({
      field: 'allergy',
      message: expect.stringContaining('Amoxicillin 500 mg (allergic to Penicillin)'),
    });
    expect((await readVisit(d1.user, d1, v.id))?.status).toBe('DRAFT');
    // Something unrelated signs without a question.
    const other = await visit(d2);
    await addAllergy(d2.user, { patientId: other.p, substance: 'Penicillin', reaction: null, severity: undefined, source: null });
    await signVisit(d2.user, d2, notes(other.id, 1, { medicines: [med('Paracetamol')] }));
    await other.free();
    const version = (await readVisit(d1.user, d1, v.id))?.version ?? 1;
    await signVisit(d1.user, d1, { ...notes(v.id, version, { medicines: [med('Amoxicillin 500 mg')] }), allergyChecked: true });
    const kept = await clinicDb(a.schema)
      .selectFrom('clinical_audit_events')
      .select('action')
      .where('entity_id', '=', v.id)
      .where('action', '=', 'prescription.allergy_checked')
      .execute();
    expect(kept).toHaveLength(1);
    // A prescription changed later is checked too.
    await openPrescription(d1.user, d1, v.id);
    const rx = (await readVisit(d1.user, d1, v.id))?.draftRx;
    await expect(
      savePrescription(d1.user, d1, { id: rx?.id ?? '', version: rx?.version ?? 1, advice: null, medicines: [med('Co-amoxiclav')] }, true),
    ).rejects.toMatchObject({ field: 'allergy' });
    await v.free();
  });
});

describe('allergies', () => {
  it('are never shown as none unless a doctor confirmed it', async () => {
    const v = await visit(d1);
    expect((await allergies(d1.user, v.p))!.status).toBe('UNKNOWN');
    await confirmNoAllergies(d1.user, v.p);
    expect((await allergies(d1.user, v.p))!.status).toBe('NO_KNOWN_ALLERGIES');
    await addAllergy(d1.user, { patientId: v.p, substance: 'Penicillin', reaction: 'Rash', severity: 'SEVERE', source: null });
    await expect(addAllergy(d1.user, { patientId: v.p, substance: 'penicillin', reaction: null, severity: undefined, source: null })).rejects.toThrow(
      'already',
    );
    await expect(confirmNoAllergies(d1.user, v.p)).rejects.toThrow('An allergy is recorded');
    await clinicDb(a.schema).updateTable('patient_allergy_status').set({ status: 'NO_KNOWN_ALLERGIES' }).where('patient_id', '=', v.p).execute();
    expect((await allergies(d1.user, v.p))!.status).toBe('ALLERGIES_RECORDED');
    const item = (await allergies(d1.user, v.p))!.items[0]!;
    await removeAllergy(d1.user, item.id, 'Wrong patient');
    expect((await allergies(d1.user, v.p))!.status).toBe('UNKNOWN');
  });
  it('are seen by reception, not the cashier, and changed only by a treating doctor', async () => {
    const v = await visit(d1);
    await addAllergy(d1.user, { patientId: v.p, substance: 'Nuts', reaction: null, severity: undefined, source: null });
    expect((await allergies(as(a, 'RECEPTIONIST'), v.p))!.items).toHaveLength(1);
    expect(await allergies(as(a, 'CASHIER'), v.p)).toBeNull();
    const id = (await allergies(a, v.p))!.items[0]!.id;
    const tries = [
      () => allergies(d2.user, v.p),
      () => addAllergy(d2.user, { patientId: v.p, substance: 'Dust', reaction: null, severity: undefined, source: null }),
      () => removeAllergy(d2.user, id, 'try'),
      () => confirmNoAllergies(d2.user, v.p),
      () => addLongTermNote(d2.user, { patientId: v.p, category: 'CONDITION', summary: 'x y z' }),
    ];
    for (const t of tries) await expect(t()).rejects.toThrow('could not be found');
  });
  it('do not cross when added and cleared at the same moment', async () => {
    for (let i = 0; i < 4; i++) {
      const d = await doc(a);
      const v = await visit(d);
      await Promise.allSettled([
        confirmNoAllergies(d.user, v.p),
        addAllergy(d.user, { patientId: v.p, substance: 'Latex', reaction: null, severity: undefined, source: null }),
      ]);
      expect((await allergies(d.user, v.p))!.status).toBe('ALLERGIES_RECORDED');
    }
  });
});

describe('a doctor running the queue', () => {
  it('is allowed for their own session only', async () => {
    const s = await ses(a, d1.id);
    const booking = await createBooking(a, { patientId: await pat(a), sessionId: s, source: 'PHONE', notes: null, key: randomUUID() });
    await assertMayRun(d1.user, { sessionId: s });
    await assertMayRun(d1.user, { appointmentId: booking });
    await assertMayRun(as(a, 'RECEPTIONIST'), { sessionId: s });
    await expect(assertMayRun(d2.user, { sessionId: s })).rejects.toThrow('not your session');
    await expect(assertMayRun(d2.user, { appointmentId: booking })).rejects.toThrow('not your session');
    await expect(assertMayRun(as(a, 'CASHIER'), { sessionId: s })).rejects.toThrow('not your session');
    await checkIn(d1.user, booking);
    await moveSession(d1.user, s, 'open');
    await callNext(d1.user, s);
    const e = await clinicDb(a.schema).selectFrom('queue_entries').select('id').where('appointment_id', '=', booking).executeTakeFirstOrThrow();
    await assertMayRun(d1.user, { entryId: e.id });
    await moveEntry(d1.user, e.id, 'start');
    await moveEntry(d1.user, e.id, 'finish');
    const later = await startVisit(d1.user, d1, booking);
    await signVisit(d1.user, d1, notes(later, 1));
    expect(await q(booking)).toBe('COMPLETED');
  });
});
