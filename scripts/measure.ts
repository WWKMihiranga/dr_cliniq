// Times what each main screen asks the database for, on a large sample clinic. For developers.
//   SEED_TAG=big npm run seed (with SEED_DAYS=1095 SEED_PATIENTS=20000), then: npx tsx --conditions=react-server scripts/measure.ts big
import { addDays, monthStart, today } from '../src/lib/time';
import type { ClinicUser } from '../src/server/auth/session';
import { listBills, waitingToPay } from '../src/server/billing/bills';
import { readOverview, todayMoney } from '../src/server/billing/overview';
import { listPayments } from '../src/server/billing/payments';
import { buildReport } from '../src/server/billing/reports';
import { listBookings } from '../src/server/clinic/bookings';
import { listDoctors } from '../src/server/clinic/doctors';
import { getPatient, patientHistory, relatedPatients, searchPatients } from '../src/server/clinic/patients';
import { listSessions } from '../src/server/clinic/sessions';
import { allergies, longTermNotes } from '../src/server/clinical/background';
import { patientVisits } from '../src/server/clinical/visits';
import { clinicDb, db } from '../src/server/db';
import { listMessages } from '../src/server/sms/outbox';

const tag = process.argv[2] ?? 'big';
const reg = await db()
  .selectFrom('registrations as r')
  .innerJoin('tenants as t', 't.id', 'r.tenant_id')
  .innerJoin('memberships as m', (j) => j.onRef('m.tenant_id', '=', 't.id').on('m.role', '=', 'MANAGER'))
  .select(['t.id', 't.schema_name', 't.clinic_name', 'm.user_id'])
  .where('r.email', '=', `ishara@riverside-${tag}.example`)
  .executeTakeFirstOrThrow();
const boss: ClinicUser = {
  sessionId: '',
  userId: reg.user_id,
  name: 'M',
  email: '',
  mfaState: 'DONE',
  role: 'MANAGER',
  tenantId: reg.id,
  clinicName: reg.clinic_name,
  schema: reg.schema_name,
};
const day = today();
const busy = await clinicDb(boss.schema)
  .selectFrom('appointments')
  .select('patient_id')
  .groupBy('patient_id')
  .orderBy((eb) => eb.fn.countAll(), 'desc')
  .limit(1)
  .executeTakeFirstOrThrow();
const phone = await clinicDb(boss.schema).selectFrom('patient_contacts').select('normalized_value').limit(1).offset(500).executeTakeFirstOrThrow();

const rows: [string, number][] = [];
async function time(label: string, work: () => Promise<unknown>) {
  await work();
  const runs: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    await work();
    runs.push(performance.now() - t);
  }
  runs.sort((a, b) => a - b);
  rows.push([label, runs[2] ?? 0]);
}

await time('Patients: newest first', () => searchPatients(boss, {}));
await time('Patients: search a name', () => searchPatients(boss, { q: 'perera' }));
await time('Patients: search a phone', () => searchPatients(boss, { q: phone.normalized_value.slice(-7) }));
await time('Patients: search a number', () => searchPatients(boss, { q: 'PAT-001234' }));
await time('Patient page (busiest patient)', () =>
  Promise.all([
    getPatient(boss, busy.patient_id),
    relatedPatients(boss, busy.patient_id),
    patientVisits(boss, busy.patient_id),
    allergies(boss, busy.patient_id),
    longTermNotes(boss, busy.patient_id),
    listBookings(boss, { patientId: busy.patient_id }),
    patientHistory(boss, busy.patient_id),
    listBills(boss, { patientId: busy.patient_id }),
    listMessages(boss.schema, { patientId: busy.patient_id }),
  ]),
);
await time('Bookings: today', () => listBookings(boss, { from: day, to: day, status: 'CONFIRMED' }));
await time('Bookings: all days, search', () => listBookings(boss, { q: 'silva' }));
await time('Sessions: this week', () => listSessions(boss, { from: day, to: addDays(day, 6) }));
await time('Doctors', () => listDoctors(boss));
await time('Cashier: waiting today', () => waitingToPay(boss, { when: 'today' }));
await time('Cashier: waiting earlier', () => waitingToPay(boss, { when: 'earlier' }));
await time('Home: money today', () => todayMoney(boss));
await time('Bills: last 30 days', () => listBills(boss, { from: addDays(day, -29), to: day }));
await time('Bills: search', () => listBills(boss, { q: 'perera' }));
await time('Bills: left to pay', () => listBills(boss, { state: 'OPEN' }));
await time('Payments: last 30 days', () => listPayments(boss, { from: addDays(day, -29), to: day }));
await time('Overview: this month', () => readOverview(boss, { from: monthStart(day), to: day }));
await time('Overview: a year', () => readOverview(boss, { from: addDays(day, -365), to: day }));
for (const kind of ['money', 'bills', 'bookings', 'patients', 'doctors', 'income', 'sessions'] as const)
  await time(`Report ${kind}: a year`, () => buildReport(boss, kind, { from: addDays(day, -365), to: day }, 'screen'));
await time('Messages: 30 days', () => listMessages(boss.schema, { from: addDays(day, -29), to: day }));

const counts = await clinicDb(boss.schema)
  .selectNoFrom((eb) => [
    eb.selectFrom('patients').select(eb.fn.countAll().as('n')).as('patients'),
    eb.selectFrom('appointments').select(eb.fn.countAll().as('n')).as('bookings'),
    eb.selectFrom('invoices').select(eb.fn.countAll().as('n')).as('bills'),
  ])
  .executeTakeFirstOrThrow();
console.log(`Clinic: ${counts.patients} patients, ${counts.bookings} bookings, ${counts.bills} bills. Middle of 5 runs:\n`);
for (const [label, ms] of rows) console.log(`${ms.toFixed(0).padStart(6)} ms  ${label}`);
process.exit(0);
