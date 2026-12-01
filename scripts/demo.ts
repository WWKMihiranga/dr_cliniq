// Fills a local or QA copy with made-up people, so there is something to look at. Never on a live site.
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { charge } from '../src/lib/billing-validation';
import { doctor as doctorRule, patient as patientRule, schedule } from '../src/lib/clinic-validation';
import { draft, medicine } from '../src/lib/clinical-validation';
import { addDays, today } from '../src/lib/time';
import { hashPassword } from '../src/server/auth/password';
import type { ClinicUser } from '../src/server/auth/session';
import { chargeBill } from '../src/server/billing/bills';
import { listServices, readSettings, saveClinicDetails } from '../src/server/billing/settings';
import { createBooking } from '../src/server/clinic/bookings';
import { catalog, createDoctor, reviewCredentials } from '../src/server/clinic/doctors';
import { createPatient } from '../src/server/clinic/patients';
import { createSchedule } from '../src/server/clinic/schedules';
import { addAllergy } from '../src/server/clinical/background';
import { signVisit, startVisit } from '../src/server/clinical/visits';
import { clinicDb, db } from '../src/server/db';
import { approveRegistration } from '../src/server/platform/clinics';
import { callNext, checkIn, moveSession } from '../src/server/queue/queue';

if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(process.env.APP_URL ?? ''))
  throw new Error('Demo data is only for a copy on this computer (APP_URL http://localhost).');
const id = randomBytes(2).toString('hex');
const password = `Demo-${randomBytes(6).toString('hex')}-A1`;
const password_hash = await hashPassword(password);
const person = async (name: string, email: string) =>
  (await db().insertInto('users').values({ name, email, password_hash }).returning('id').executeTakeFirstOrThrow()).id;

const admin = await person('Demo Admin', `admin-${id}@example.com`);
await (async () => {
  const pg = (await import('pg')).default;
  const c = new pg.Client({ connectionString: process.env.OWNER_DATABASE_URL });
  await c.connect();
  await c.query('INSERT INTO platform.admins (user_id) VALUES ($1)', [admin]);
  await c.end();
})();
const reg = await db()
  .insertInto('registrations')
  .values({
    clinic_name: `Demo Clinic ${id}`,
    owner_name: 'Demo Manager',
    email: `manager-${id}@example.com`,
    mobile: '+94700000001',
    address: '1 Sample Road, Colombo',
    password_hash,
  })
  .returning('id')
  .executeTakeFirstOrThrow();
await approveRegistration(reg.id, admin);
const t = await db()
  .selectFrom('registrations as r')
  .innerJoin('tenants as t', 't.id', 'r.tenant_id')
  .innerJoin('memberships as m', 'm.tenant_id', 't.id')
  .select(['t.id', 't.schema_name', 't.clinic_name', 'm.user_id'])
  .where('r.id', '=', reg.id)
  .executeTakeFirstOrThrow();
const boss: ClinicUser = {
  sessionId: '',
  userId: t.user_id,
  name: 'Demo Manager',
  email: '',
  mfaState: 'DONE',
  role: 'MANAGER',
  tenantId: t.id,
  clinicName: t.clinic_name,
  schema: t.schema_name,
};
const c = clinicDb(t.schema_name);
const s0 = await readSettings(boss);
await saveClinicDetails(boss, { displayName: t.clinic_name, address: '1 Sample Road\nColombo', contact: '011 000 0000', version: s0.version });
const join = async (name: string, job: 'CASHIER' | 'RECEPTIONIST' | 'DOCTOR') => {
  const user = await person(name, `${job.toLowerCase()}${job === 'DOCTOR' ? name.at(-1)?.toLowerCase() : ''}-${id}@example.com`);
  await db().insertInto('memberships').values({ tenant_id: t.id, user_id: user, role: job }).execute();
  return user;
};
await join('Demo Receptionist', 'RECEPTIONIST');
const till: ClinicUser = { ...boss, userId: await join('Demo Cashier', 'CASHIER'), role: 'CASHIER', name: 'Demo Cashier' };

const [specs, quals] = await Promise.all([catalog('specialization'), catalog('qualification')]);
const doctors: { id: string; user: ClinicUser }[] = [];
for (const [n, letter] of ['A', 'B'].entries()) {
  const d = await createDoctor(
    boss,
    doctorRule.parse({
      fullName: `Dr Demo ${letter}`,
      specializationId: specs[n]?.id,
      qualificationId: quals[0]?.id,
      contactNumber: `070000010${n}`,
      councilNumber: n === 0 ? `DEMO ${id.toUpperCase()}` : '',
    }),
  );
  const user = await join(`Dr Demo ${letter}`, 'DOCTOR');
  await c.insertInto('doctor_user_links').values({ id: randomUUID(), doctor_id: d, user_id: user }).execute();
  // Doctor B stays unchecked, so the "papers not checked" rules can be tried.
  if (n === 0) await reviewCredentials(boss, d, 'VERIFIED');
  await createSchedule(
    boss,
    schedule.parse({
      doctorId: d,
      days: ['1', '3', '5'],
      startTime: '17:00',
      endTime: '20:00',
      capacity: '15',
      minutesEach: '10',
      from: addDays(today(), 1),
      until: '',
      horizon: '60',
    }),
  );
  doctors.push({ id: d, user: { ...boss, userId: user, role: 'DOCTOR', name: `Dr Demo ${letter}` } });
}
const people: string[] = [];
for (let n = 1; n <= 14; n++)
  people.push(
    await createPatient(
      boss,
      patientRule.parse({
        fullName: `Sample Patient ${String(n).padStart(2, '0')}`,
        phone: `07000002${String(n).padStart(2, '0')}`,
        age: String(5 + n * 4),
        sex: n % 2 ? 'FEMALE' : 'MALE',
      }),
      randomUUID(),
    ),
  );
const a = doctors[0];
if (!a) throw new Error('No doctor');
await addAllergy(a.user, { patientId: people[0] ?? '', substance: 'Sample medicine X', reaction: 'Rash', severity: 'SEVERE', source: null } as never).catch(
  () => {},
);
const session = randomUUID();
await c
  .insertInto('consultation_sessions')
  .values({
    id: session,
    doctor_id: a.id,
    local_date: today(),
    start_at: sql`now() - interval '30 minutes'` as never,
    end_at: sql`now() + interval '4 hours'` as never,
    timezone: 'Asia/Colombo',
    capacity: 24,
    expected_duration_minutes: 10,
    created_by: boss.userId,
  })
  .execute();
const bookings: string[] = [];
for (const p of people.slice(0, 9))
  bookings.push(await createBooking(boss, { patientId: p, sessionId: session, source: 'PHONE', notes: null, key: randomUUID() }));
await moveSession(boss, session, 'open');
for (const b of bookings.slice(0, 6)) await checkIn(boss, b);
const prices = await listServices(boss, { active: true });
const fees = prices.filter((p) => p.on_every_visit);
for (let n = 0; n < 3; n++) {
  await callNext(a.user, session);
  const b = bookings[n] ?? '';
  const v = await startVisit(a.user, a, b);
  await signVisit(
    a.user,
    a,
    draft.parse({
      id: v,
      version: 1,
      complaint: 'Sample complaint',
      assessment: 'Sample assessment',
      medicines: [medicine.parse({ name: 'Sample medicine A', dose: '1 tablet', frequency: 'Twice a day', duration: '5 days', quantity: '10' })],
    }),
  );
  if (n < 2)
    await chargeBill(
      till,
      charge.parse({
        id: null,
        version: null,
        patientId: people[n],
        bookingId: b,
        items: fees.map((f) => ({ serviceId: f.id, quantity: 1, unitPrice: f.price, discount: '0' })),
        expected: String(fees.reduce((sum, f) => sum + Math.round(Number(f.price) * 100), 0) / 100),
        key: randomUUID(),
        method: n ? 'CARD_EXTERNAL' : 'CASH',
        reference: '',
      }),
    );
}
console.log(`
Demo clinic ready: ${t.clinic_name}
Password for everyone below: ${password}

  Platform admin   admin-${id}@example.com          (sign in at /admin/sign-in; sets up two-step sign in first)
  Manager          manager-${id}@example.com
  Receptionist     receptionist-${id}@example.com
  Cashier          cashier-${id}@example.com
  Doctor           doctora-${id}@example.com        (papers checked, has a session open now)
  Doctor           doctorb-${id}@example.com        (papers not checked)

Write these down: the password is not shown again.`);
process.exit(0);
