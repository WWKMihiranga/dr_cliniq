import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { beforeAll, describe, expect, it } from 'vitest';
import { doctor as doctorRule, patient as patientRule, schedule as scheduleRule, sessionEdit, session as sessionRule } from '@/lib/clinic-validation';
import { addDays, today, weekday } from '@/lib/time';
import { hashPassword } from '@/server/auth/password';
import type { ClinicUser } from '@/server/auth/session';
import { ownDoctor } from '@/server/clinic/access';
import { cancelBooking, createBooking, getBooking, listBookings, moveBooking } from '@/server/clinic/bookings';
import { catalog, createDoctor, deactivateDoctor, getDoctor, inviteDoctor, reactivateDoctor, reviewCredentials, updateDoctor } from '@/server/clinic/doctors';
import { closePatient, createPatient, getPatient, PossibleDuplicate, relatedPatients, searchPatients, updatePatient } from '@/server/clinic/patients';
import { createSchedule, extendSchedule, listSchedules, resizeSchedule, startSchedule, stopSchedule } from '@/server/clinic/schedules';
import { cancelSession, createSession, getSession, listSessions, stillToTell, updateSession } from '@/server/clinic/sessions';
import { clinicDb, db } from '@/server/db';
import { UserError } from '@/server/errors';
import { approveRegistration } from '@/server/platform/clinics';
import { accept } from '@/server/platform/staff';
import { checkIn } from '@/server/queue/queue';

const run = randomUUID().slice(0, 8);
const PASS = 'Synthetic-Pass-1!';
let a: ClinicUser;
let b: ClinicUser;
let phoneSeq = 1000000 + Math.floor(Math.random() * 8000000);

async function clinic(label: string, adminId: string): Promise<ClinicUser> {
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
async function doc(u: ClinicUser, name = `Dr ${randomUUID().slice(0, 6)}`, extra = {}) {
  const [s, q] = await Promise.all([catalog('specialization'), catalog('qualification')]);
  return createDoctor(u, doctorRule.parse({ fullName: name, specializationId: s[0]!.id, qualificationId: q[0]!.id, contactNumber: '0771234567', ...extra }));
}
const form = (extra = {}) => patientRule.parse({ fullName: `Pat ${randomUUID().slice(0, 8)}`, phone: `077${phoneSeq++}`, ...extra });
const pat = (u: ClinicUser, extra = {}) => createPatient(u, form(extra), randomUUID());
const ses = (u: ClinicUser, doctorId: string, extra = {}) =>
  createSession(u, sessionRule.parse({ doctorId, date: addDays(today(), 3), startTime: '09:00', endTime: '12:00', capacity: 10, minutesEach: 10, ...extra }));
const bk = (u: ClinicUser, patientId: string, sessionId: string, key = randomUUID()) =>
  createBooking(u, { patientId, sessionId, source: 'PHONE', notes: null, key });
const failed = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'rejected').map((x) => (x as PromiseRejectedResult).reason);

beforeAll(async () => {
  process.env.APP_URL = 'http://localhost:3000';
  const u = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `adm_${run}@example.com`, password_hash: await hashPassword(PASS) })
    .returning('id')
    .executeTakeFirstOrThrow();
  [a, b] = await Promise.all([clinic('Deska', u.id), clinic('Deskb', u.id)]);
});

describe('doctors', () => {
  it('asks before adding the same name, even when two people add at once', async () => {
    const name = `Same Name ${run}`;
    const r = await Promise.allSettled([doc(a, name), doc(a, name)]);
    expect(failed(r)).toHaveLength(1);
    expect(failed(r)[0]).toBeInstanceOf(UserError);
    await doc(a, name, { confirmDuplicate: 'on' });
  });
  it('refuses a stale edit', async () => {
    const id = await doc(a);
    const d = (await getDoctor(a, id))!;
    const input = {
      id,
      version: d.version,
      fullName: 'New Name',
      displayName: null,
      councilNumber: null,
      specializationId: d.specialization_id!,
      qualificationId: d.qualification_id!,
      contactNumber: undefined,
      email: undefined,
      confirmDuplicate: undefined,
    };
    await updateDoctor(a, input);
    await expect(updateDoctor(a, input)).rejects.toThrow('Someone else');
  });
  it('cannot be turned off with patients booked, and otherwise clears the calendar', async () => {
    const id = await doc(a);
    const s = await ses(a, id);
    const p = await pat(a);
    const booking = await bk(a, p, s);
    await expect(deactivateDoctor(a, id)).rejects.toThrow('Patients are booked');
    await cancelBooking(a, booking, 'test reason');
    expect(await deactivateDoctor(a, id)).toBe(1);
    expect((await getSession(a, s))!.status).toBe('CANCELLED');
    await expect(ses(a, id)).rejects.toBeInstanceOf(UserError);
    await reactivateDoctor(a, id);
  });
  it('never leaves a live booking with a doctor who was turned off at the same moment', async () => {
    for (let i = 0; i < 5; i++) {
      const id = await doc(a);
      const s = await ses(a, id);
      const p = await pat(a);
      await Promise.allSettled([bk(a, p, s), deactivateDoctor(a, id)]);
      const live = (await listBookings(a, { sessionId: s, status: 'CONFIRMED' })).total;
      const status = (await getDoctor(a, id))!.status;
      expect([live, status]).not.toEqual([1, 'INACTIVE']);
    }
  });
});

describe('weekly schedules', () => {
  const plan = (doctorId: string, extra = {}) =>
    scheduleRule.parse({
      doctorId,
      days: [weekday(addDays(today(), 1))],
      startTime: '09:00',
      endTime: '12:00',
      capacity: 18,
      minutesEach: 10,
      from: today(),
      horizon: 28,
      ...extra,
    });
  it('makes sessions on the right days at Sri Lanka time, and skips clashes', async () => {
    const id = await doc(a);
    await ses(a, id, { date: addDays(today(), 8), startTime: '10:00', endTime: '11:00', capacity: 6 });
    const made = await createSchedule(a, plan(id));
    expect(made.created).toBe(3);
    expect(made.clashes).toEqual([addDays(today(), 8)]);
    const rows = await listSessions(a, { doctorId: id, from: today() });
    for (const r of rows) expect(weekday(r.local_date)).toBe(weekday(addDays(today(), 1)));
    expect(rows[0]!.start_at.toISOString()).toBe(`${addDays(today(), 1)}T03:30:00.000Z`);
  });
  it('rejects overlaps, also when saved twice at once', async () => {
    const id = await doc(a);
    const r = await Promise.allSettled([createSchedule(a, plan(id)), createSchedule(a, plan(id))]);
    expect(failed(r)).toHaveLength(1);
    await expect(createSchedule(a, plan(id, { startTime: '11:00', endTime: '13:00', capacity: 10 }))).rejects.toThrow('clashes');
  });
  it('rejects more patients than fit', () => {
    expect(
      scheduleRule.safeParse({
        doctorId: randomUUID(),
        days: ['1'],
        startTime: '09:00',
        endTime: '10:00',
        capacity: '7',
        minutesEach: '10',
        from: today(),
        horizon: '30',
      }).success,
    ).toBe(false);
  });
  it('runs past midnight, and clashes with the next morning', async () => {
    const id = await doc(a);
    const day = addDays(today(), 1);
    await createSchedule(a, plan(id, { days: [weekday(day)], startTime: '20:00', endTime: '01:00', capacity: 20, horizon: 7 }));
    const [first] = await listSessions(a, { doctorId: id, from: day, to: day });
    expect(first!.start_at.toISOString()).toBe(`${day}T14:30:00.000Z`);
    expect(first!.end_at.toISOString()).toBe(`${day}T19:30:00.000Z`);
    await expect(createSchedule(a, plan(id, { days: [weekday(addDays(day, 1))], startTime: '00:30', endTime: '02:00', capacity: 5 }))).rejects.toThrow(
      'clashes',
    );
    await createSchedule(a, plan(id, { days: [weekday(addDays(day, 1))], startTime: '01:00', endTime: '02:00', capacity: 5, horizon: 7 }));
    expect(scheduleRule.safeParse({ ...plan(id), startTime: '20:00', endTime: '09:00' }).success).toBe(false);
  });
  it('stops, keeps booked sessions, starts again, extends and resizes', async () => {
    const id = await doc(a);
    await createSchedule(a, plan(id));
    const tpl = (await listSchedules(a, id))[0]!;
    const rows = await listSessions(a, { doctorId: id });
    for (let i = 0; i < 3; i++) await bk(a, await pat(a), rows[0]!.id);
    expect(await resizeSchedule(a, { id: tpl.id, capacity: 2, minutesEach: 15 })).toEqual({ updated: 3, skipped: [rows[0]!.local_date] });
    await expect(resizeSchedule(a, { id: tpl.id, capacity: 100, minutesEach: 10 })).rejects.toBeInstanceOf(UserError);
    expect(await stopSchedule(a, tpl.id, 'holiday')).toEqual({ cancelled: 3, kept: [rows[0]!.local_date] });
    const again = await startSchedule(a, tpl.id);
    expect(again.clashes).toEqual([]);
    expect(again.created).toBeGreaterThan(8);
    const more = await extendSchedule(a, tpl.id, 14);
    expect(more.created).toBe(2);
  });
});

describe('sessions', () => {
  it('cannot overlap for one doctor, but can for two', async () => {
    const [d1, d2] = [await doc(a), await doc(a)];
    const r = await Promise.allSettled([ses(a, d1), ses(a, d1, { startTime: '11:00', endTime: '13:00' }), ses(a, d2)]);
    expect(failed(r)).toHaveLength(1);
    await ses(a, d1, { date: addDays(today(), 4), startTime: '09:00', endTime: '10:00', capacity: 5 });
    await ses(a, d1, { date: addDays(today(), 4), startTime: '10:00', endTime: '11:00', capacity: 5 });
    await expect(ses(a, d2, { date: addDays(today(), -1) })).rejects.toThrow('passed');
  });
  it('can run past midnight, and stays on today’s list until it ends', async () => {
    const d = await doc(a);
    const day = addDays(today(), 3);
    const id = await ses(a, d, { date: day, startTime: '20:00', endTime: '01:00', capacity: 10 });
    const s = (await getSession(a, id))!;
    expect(s.local_date).toBe(day);
    expect(s.end_at.toISOString()).toBe(`${day}T19:30:00.000Z`);
    expect(sessionRule.safeParse({ doctorId: d, date: day, startTime: '20:00', endTime: '09:00', capacity: 5, minutesEach: 10 }).success).toBe(false);
    // Last night's session, still running now.
    const late = await ses(a, d, { date: addDays(today(), 5) });
    await clinicDb(a.schema)
      .updateTable('consultation_sessions')
      .set({ local_date: addDays(today(), -1), start_at: new Date(Date.now() - 3 * 3_600_000), end_at: new Date(Date.now() + 2 * 3_600_000) })
      .where('id', '=', late)
      .execute();
    expect((await listSessions(a, { today: true, doctorId: d })).map((r) => r.id)).toEqual([late]);
    const booking = await bk(a, await pat(a), late);
    await checkIn(a, booking);
  });
  it('protects booked patients when it changes', async () => {
    const s = await ses(a, await doc(a));
    for (let i = 0; i < 3; i++) await bk(a, await pat(a), s);
    const at = async (extra = {}) =>
      sessionEdit.parse({
        id: s,
        version: (await getSession(a, s))!.version,
        date: addDays(today(), 3),
        startTime: '09:00',
        endTime: '12:00',
        capacity: 10,
        minutesEach: 10,
        ...extra,
      });
    await expect(updateSession(a, await at({ capacity: 2 }))).rejects.toThrow('already booked');
    await expect(updateSession(a, await at({ startTime: '10:00' }))).rejects.toThrow('tell them');
    await updateSession(a, await at({ startTime: '10:00', told: 'on' }));
    expect(sessionEdit.safeParse({ ...(await at()), capacity: 99 }).success).toBe(false);
  });
  it('cancels every booking with it', async () => {
    const s = await ses(a, await doc(a));
    const booking = await bk(a, await pat(a), s);
    expect(await cancelSession(a, s, 'doctor is away')).toBe(1);
    // With text messages off for this clinic, reception is shown who to phone, with their number.
    const untold = await stillToTell(a, s);
    expect(untold).toHaveLength(1);
    expect(untold[0]?.phone).toMatch(/^\+94/);
    // Once a message did go, they are no longer on the list.
    const sent = randomUUID();
    await clinicDb(a.schema)
      .insertInto('notification_outbox')
      .values({
        id: sent,
        appointment_id: booking,
        session_id: s,
        event_type: 'CANCELLATION',
        status: 'SUBMITTED',
        recipient_masked: 'x',
        recipient_e164_hash: 'x',
        dedupe_key: `t:${sent}`,
      })
      .execute();
    expect(await stillToTell(a, s)).toHaveLength(0);
    const row = (await getBooking(a, booking))!;
    expect([row.status, row.state]).toEqual(['CANCELLED', 'INVALIDATED']);
    await expect(bk(a, await pat(a), s)).rejects.toThrow('no longer taking');
  });
});

describe('patients', () => {
  it('spots the same person, allows family on one phone, and checks two desks in turn', async () => {
    const one = form({ dateOfBirth: '1990-05-01' });
    await createPatient(a, one, randomUUID());
    const dup = await createPatient(a, one, randomUUID()).catch((e) => e);
    expect(dup).toBeInstanceOf(PossibleDuplicate);
    expect(dup.matches[0].strong).toBe(true);
    expect(dup.matches[0].phone).not.toContain(one.phone!.slice(3, 9));
    const sister = form({ phone: one.phone });
    const shared = await createPatient(a, sister, randomUUID()).catch((e) => e);
    expect(shared.matches[0].strong).toBe(false);
    const id = await createPatient(a, { ...sister, confirmDifferent: 'on' }, randomUUID());
    expect((await relatedPatients(a, id)).map((r) => r.full_name)).toEqual([one.fullName]);
    const two = form();
    expect(failed(await Promise.allSettled([createPatient(a, two, randomUUID()), createPatient(a, two, randomUUID())]))).toHaveLength(1);
  });
  it('gives back the same patient for a double tap', async () => {
    const key = randomUUID();
    const input = form();
    const r = await Promise.all([createPatient(a, input, key), createPatient(a, input, key)]);
    expect(r[0]).toBe(r[1]);
    // A repeat does not use up a number: the next patient gets the very next one.
    expect(await createPatient(a, input, key)).toBe(r[0]);
    const number = async (id: string) => Number((await getPatient(a, id))!.patient_number.slice(4));
    expect((await number(await pat(a))) - (await number(r[0]!))).toBe(1);
  });
  it('is found by name, number, and phone written either way', async () => {
    const input = form({ fullName: `Find Me 100% ${run}`, phone: '0719876543' });
    const id = await createPatient(a, input, randomUUID());
    const p = (await getPatient(a, id))!;
    for (const q of ['find me', '100%', p.patient_number.toLowerCase(), '071987', '+94 71 987 6543', '9471987']) {
      expect(
        (await searchPatients(a, { q })).items.map((x) => x.id),
        q,
      ).toContain(id);
    }
    expect((await searchPatients(b, { q: 'find me' })).total).toBe(0);
    expect(await getPatient(b, id)).toBeNull();
  });
  it('needs a phone or a reason', () => {
    expect(patientRule.safeParse({ fullName: 'No Phone' }).success).toBe(false);
    expect(patientRule.safeParse({ fullName: 'No Phone', noPhoneReason: 'Baby, mother is abroad' }).success).toBe(true);
    expect(patientRule.safeParse({ fullName: 'X', phone: '12' }).success).toBe(false);
  });
  it('keeps when an age was recorded unless the age changes', async () => {
    const id = await pat(a, { age: '40' });
    await clinicDb(a.schema).updateTable('patients').set({ age_recorded_on: '2020-01-01' }).where('id', '=', id).execute();
    const p = (await getPatient(a, id))!;
    await updatePatient(a, id, p.version, form({ fullName: 'Renamed', age: '40' }));
    expect((await getPatient(a, id))!.age_recorded_on).toBe('2020-01-01');
    await expect(updatePatient(a, id, p.version, form())).rejects.toThrow('Someone else');
  });
  it('can be changed after a message was sent, keeping unchanged numbers and the message history', async () => {
    const phone = `077${phoneSeq++}`;
    const id = await pat(a, { phone });
    const c = clinicDb(a.schema);
    const contact = await c.selectFrom('patient_contacts').select('id').where('patient_id', '=', id).executeTakeFirstOrThrow();
    const message = randomUUID();
    await c
      .insertInto('notification_outbox')
      .values({
        id: message,
        patient_id: id,
        contact_id: contact.id,
        event_type: 'BOOKING_CONFIRMATION',
        recipient_masked: '••• 1234',
        recipient_e164_hash: 'x',
        dedupe_key: `t:${message}`,
      })
      .execute();
    // Same number, another name: the number's record stays.
    await updatePatient(a, id, (await getPatient(a, id))!.version, form({ fullName: 'Same Phone', phone }));
    expect((await getPatient(a, id))!.contacts.map((x) => x.id)).toEqual([contact.id]);
    // A new number: the old one goes, and the message is still there.
    await updatePatient(a, id, (await getPatient(a, id))!.version, form({ fullName: 'New Phone', phone2: phone }));
    expect((await getPatient(a, id))!.contacts).toHaveLength(2);
    await updatePatient(a, id, (await getPatient(a, id))!.version, form({ fullName: 'New Phone' }));
    expect((await getPatient(a, id))!.contacts.some((x) => x.id === contact.id)).toBe(false);
    expect(
      (await c.selectFrom('notification_outbox').select(['contact_id', 'recipient_masked']).where('id', '=', message).executeTakeFirstOrThrow())
        .recipient_masked,
    ).toBe('••• 1234');
  });
});

describe('bookings', () => {
  it('never gives a number twice or goes over capacity under pressure', async () => {
    const s = await ses(a, await doc(a), { capacity: 5 });
    const people = await Promise.all(Array.from({ length: 9 }, () => pat(a)));
    const r = await Promise.allSettled(people.map((p) => bk(a, p, s)));
    expect(failed(r)).toHaveLength(4);
    const { items } = await listBookings(a, { sessionId: s, all: true });
    expect(items.map((i) => i.queue_number)).toEqual([1, 2, 3, 4, 5]);
    await cancelBooking(a, items[1]!.id, 'changed mind');
    const id = await bk(a, people.find((p) => !items.some((i) => i.patient_id === p))!, s);
    expect((await getBooking(a, id))!.queue_number).toBe(6);
  });
  it('books once for a double tap, and once per patient per session', async () => {
    const s = await ses(a, await doc(a));
    const p = await pat(a);
    const key = randomUUID();
    const r = await Promise.all([bk(a, p, s, key), bk(a, p, s, key)]);
    expect(r[0]).toBe(r[1]);
    await expect(bk(a, p, s)).rejects.toThrow('already booked');
    await expect(bk(a, await pat(a), s, key)).rejects.toThrow('already sent');
  });
  it('moves, keeps the trail, and gives the place back', async () => {
    const d = await doc(a);
    const s1 = await ses(a, d, { capacity: 1 });
    const s2 = await ses(a, d, { date: addDays(today(), 5), capacity: 1 });
    const first = await bk(a, await pat(a), s1);
    const r = await Promise.allSettled([
      moveBooking(a, { id: first, sessionId: s2, reason: null, key: randomUUID() }),
      moveBooking(a, { id: first, sessionId: s2, reason: null, key: randomUUID() }),
    ]);
    expect(failed(r)).toHaveLength(1);
    const old = (await getBooking(a, first))!;
    expect([old.status, old.state]).toEqual(['RESCHEDULED', 'INVALIDATED']);
    expect((await getBooking(a, old.movedTo!))!.rescheduled_from_id).toBe(first);
    await bk(a, await pat(a), s1);
    const stuck = await bk(a, await pat(a), await ses(a, await doc(a)));
    await expect(moveBooking(a, { id: stuck, sessionId: s2, reason: null, key: randomUUID() })).rejects.toThrow('full');
    expect((await getBooking(a, stuck))!.status).toBe('CONFIRMED');
  });
  it('cannot be cancelled after the patient arrives', async () => {
    const id = await bk(a, await pat(a), await ses(a, await doc(a)));
    await clinicDb(a.schema).updateTable('queue_entries').set({ state: 'WAITING', checked_in_at: new Date() }).where('appointment_id', '=', id).execute();
    await expect(cancelBooking(a, id, 'too late')).rejects.toThrow('arrived');
  });
  it('stops a record being closed while bookings are still to come, and a closed record being checked in', async () => {
    const d = await doc(a);
    const p = await pat(a);
    const id = await bk(a, p, await ses(a, d));
    await expect(closePatient(a, p, 'moved away')).rejects.toThrow('1 upcoming booking');
    expect((await getPatient(a, p))?.status).toBe('ACTIVE');
    await cancelBooking(a, id, 'moving away');
    await closePatient(a, p, 'moved away');
    expect((await getPatient(a, p))?.status).toBe('INACTIVE');
    // Closed before this rule: the booking is still there, but the patient cannot be marked as arrived.
    const q = await pat(a);
    const now = await createSession(a, sessionRule.parse({ doctorId: d, date: today(), startTime: '00:00', endTime: '23:59', capacity: 10, minutesEach: 10 }));
    const booked = await bk(a, q, now);
    await clinicDb(a.schema).updateTable('patients').set({ status: 'INACTIVE' }).where('id', '=', q).execute();
    await expect(checkIn(a, booked)).rejects.toThrow('closed');
  });
  it('is refused for closed patients, and across clinics', async () => {
    const p = await pat(a);
    const s = await ses(a, await doc(a));
    await closePatient(a, p, 'moved away');
    await expect(bk(a, p, s)).rejects.toThrow('closed');
    await expect(bk(b, p, s)).rejects.toThrow('could not be found');
  });
  it('survives cancelling, moving and session cancelling all at once', async () => {
    const d = await doc(a);
    const s1 = await ses(a, d);
    const s2 = await ses(a, d, { date: addDays(today(), 6) });
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push(await bk(a, await pat(a), s1));
    const r = await Promise.allSettled([
      cancelSession(a, s1, 'all off'),
      ...ids.map((id, i) => (i % 2 ? cancelBooking(a, id, 'one off') : moveBooking(a, { id, sessionId: s2, reason: null, key: randomUUID() }))),
    ]);
    for (const e of failed(r)) expect(e).toBeInstanceOf(UserError);
    expect((await listBookings(a, { sessionId: s1, status: 'CONFIRMED' })).total).toBe(0);
  });
});

describe('a doctor’s account', () => {
  it('joins by invite, sees only their patients, and loses access when suspended', async () => {
    const id = await doc(a);
    const token = (await inviteDoctor(a, id, `doc_${run}@example.com`)).split('/').pop()!;
    await accept({ token, name: 'Doctor Person', password: PASS });
    await expect(inviteDoctor(a, id, `doc2_${run}@example.com`)).rejects.toThrow('already has');
    const u = await db().selectFrom('users').select('id').where('email', '=', `doc_${run}@example.com`).executeTakeFirstOrThrow();
    const me: ClinicUser = { ...a, userId: u.id, role: 'DOCTOR' };
    expect((await ownDoctor(me))?.id).toBe(id);
    const [mine, cancelled, seen, other] = [await pat(a), await pat(a), await pat(a), await pat(a)];
    const s = await ses(a, id);
    await bk(a, mine, s);
    await cancelBooking(a, await bk(a, cancelled, s), 'not coming');
    const visit = await bk(a, seen, s);
    await sql`INSERT INTO ${sql.table(`${a.schema}.clinical_encounters`)} (id, appointment_id, patient_id, doctor_id, session_id, created_by) VALUES (gen_random_uuid(), ${visit}, ${seen}, ${id}, ${s}, ${u.id})`.execute(
      clinicDb(a.schema),
    );
    await cancelBooking(a, visit, 'after a visit');
    expect((await searchPatients(me, {})).items.map((p) => p.id).sort()).toEqual([mine, seen].sort());
    expect(await getPatient(me, cancelled)).toBeNull();
    expect(await getPatient(me, other)).toBeNull();
    await reviewCredentials(a, id, 'SUSPENDED');
    expect((await searchPatients({ ...me }, {})).total).toBe(0);
    expect(await ownDoctor({ ...me })).toBeNull();
  });
});
