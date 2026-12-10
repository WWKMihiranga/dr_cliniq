// Fills a copy on this computer with a busy, made-up clinic: three months of history, a queue running now, and bookings ahead.
// Every person, clinic and number here is invented. Never run this against a live site.
//   npm run seed            add the sample clinics
//   npm run seed -- --fresh remove an earlier sample first
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { charge, service as serviceRule } from '../src/lib/billing-validation';
import { doctor as doctorRule, schedule as scheduleRule } from '../src/lib/clinic-validation';
import { draft, medicine as medicineRule } from '../src/lib/clinical-validation';
import { maskPhone, showPhone } from '../src/lib/phone';
import { addDays, today, weekday } from '../src/lib/time';
import { hashPassword } from '../src/server/auth/password';
import type { ClinicUser } from '../src/server/auth/session';
import { chargeBill, saveDraft } from '../src/server/billing/bills';
import { addService, listServices, readSettings, saveClinicDetails, savePatientNotice } from '../src/server/billing/settings';
import { createBooking } from '../src/server/clinic/bookings';
import { catalog, createDoctor, reviewCredentials } from '../src/server/clinic/doctors';
import { createSchedule } from '../src/server/clinic/schedules';
import { signVisit, startVisit } from '../src/server/clinical/visits';
import { clinicDb } from '../src/server/db';
import { approveRegistration, rejectRegistration } from '../src/server/platform/clinics';
import { invite } from '../src/server/platform/staff';
import { callNext, checkIn, moveSession } from '../src/server/queue/queue';

if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(process.env.APP_URL ?? ''))
  throw new Error('Sample data is only for a copy on this computer (APP_URL http://localhost).');
const OWNER = process.env.OWNER_DATABASE_URL ?? '';
// SEED_TAG makes a second, separate sample beside the first, for trying the script out.
const TAG = process.env.SEED_TAG ? `-${process.env.SEED_TAG}` : '';
const at$ = (name: string) => `${name}${TAG}.example`;
// 'nirostiq' stays in the list so --fresh still clears samples made before the name changed.
const DOMAINS = ['riverside', 'lotus', 'drcliniq', 'nirostiq', 'hillside', 'sunrise'].map(at$);

// ---------- a repeatable dice ----------
let state = 20261203;
const rnd = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)] as T;
const chance = (p: number) => rnd() < p;
const between = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const minutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const money = (cents: number) => (cents / 100).toFixed(2);
const pad = (n: number) => String(n).padStart(6, '0');

// ---------- people ----------
const SINHALA_M = [
  'Kasun',
  'Nuwan',
  'Chaminda',
  'Saman',
  'Pradeep',
  'Tharindu',
  'Lahiru',
  'Dinesh',
  'Asanka',
  'Ruwan',
  'Sunil',
  'Mahesh',
  'Chathura',
  'Isuru',
  'Dilan',
  'Upul',
  'Gayan',
  'Janaka',
  'Sampath',
  'Nalin',
  'Bandula',
  'Hiran',
  'Sachith',
  'Kavindu',
  'Ravindu',
];
const SINHALA_F = [
  'Kumari',
  'Dilani',
  'Nimali',
  'Ruwani',
  'Sanduni',
  'Chathurika',
  'Malini',
  'Ishara',
  'Hasini',
  'Nadeesha',
  'Anusha',
  'Sewwandi',
  'Thilini',
  'Gayani',
  'Dulani',
  'Sachini',
  'Piyumi',
  'Madhavi',
  'Shanika',
  'Kalpana',
  'Nethmi',
  'Yasodha',
  'Iresha',
  'Achini',
  'Dinithi',
];
const SINHALA_S = [
  'Perera',
  'Fernando',
  'Silva',
  'Jayasinghe',
  'Bandara',
  'Herath',
  'Wickramasinghe',
  'Rathnayake',
  'Dissanayake',
  'Senanayake',
  'Gunawardena',
  'Karunaratne',
  'Wijesinghe',
  'Ekanayake',
  'Abeysekara',
  'Rajapaksha',
  'Kumarasinghe',
  'Liyanage',
  'Weerasinghe',
  'Peiris',
  'Samarasinghe',
  'Amarasekara',
  'Munasinghe',
  'Kulathunga',
  'Madushanka',
];
const TAMIL_M = ['Suresh', 'Ganesh', 'Kumaran', 'Rajesh', 'Senthil', 'Thushanth', 'Arun', 'Kajan', 'Vithushan', 'Pirasanth'];
const TAMIL_F = ['Priya', 'Anitha', 'Kavitha', 'Lakshmi', 'Tharshini', 'Nirosha', 'Yalini', 'Sinthuja', 'Abirami', 'Mathumitha'];
const TAMIL_S = ['Nadarajah', 'Rajan', 'Sivakumar', 'Selvaraj', 'Kanagaratnam', 'Thevarajah', 'Arumugam', 'Balasubramaniam', 'Ponnambalam', 'Murugesu'];
const MUSLIM_M = ['Mohamed Rizwan', 'Ahamed Fazil', 'Mohamed Imran', 'Rifkhan', 'Mohamed Nasar', 'Ashraf', 'Mohamed Ilham', 'Fawaz'];
const MUSLIM_F = ['Fathima Nazeera', 'Fathima Rifka', 'Sithy Nisha', 'Aysha', 'Fathima Shifna', 'Rizna', 'Nusra', 'Hafsa'];
const MUSLIM_S = ['Nazeer', 'Farook', 'Hameed', 'Ismail', 'Cassim', 'Marikar', 'Samsudeen', 'Jaleel'];
const BURGHER = [
  ['Michelle', 'de Kretser'],
  ['Andrew', 'Van Langenberg'],
  ['Sharon', 'Ludowyk'],
  ['Brian', 'Ebert'],
  ['Natalie', 'Jansz'],
];
const PLACES = [
  'Peradeniya Road, Kandy',
  'Katugastota Road, Kandy',
  'William Gopallawa Mawatha, Kandy',
  'Ampitiya Road, Kandy',
  'Kandy Road, Peradeniya',
  'Main Street, Katugastota',
  'Gampola Road, Pilimatalawa',
  'Digana Road, Kundasale',
  'Temple Road, Gelioya',
  'Hospital Road, Gampola',
  'Lake Round, Kandy',
  'Mahanuwara Road, Ampitiya',
  'Galaha Road, Peradeniya',
  'Hantana Road, Kandy',
];

type Person = { name: string; sex: 'MALE' | 'FEMALE' };
function person(sex: 'MALE' | 'FEMALE' = chance(0.5) ? 'MALE' : 'FEMALE', surname?: string): Person {
  const r = rnd();
  if (r < 0.7) return { name: `${pick(sex === 'MALE' ? SINHALA_M : SINHALA_F)} ${surname ?? pick(SINHALA_S)}`, sex };
  if (r < 0.88) return { name: `${pick(sex === 'MALE' ? TAMIL_M : TAMIL_F)} ${surname ?? pick(TAMIL_S)}`, sex };
  if (r < 0.98) return { name: `${pick(sex === 'MALE' ? MUSLIM_M : MUSLIM_F)} ${surname ?? pick(MUSLIM_S)}`, sex };
  const [first, last] = pick(BURGHER);
  return { name: `${first} ${last}`, sex: ['Michelle', 'Sharon', 'Natalie'].includes(first ?? '') ? 'FEMALE' : 'MALE' };
}
const usedPhones = new Set<string>();
function phone(): string {
  for (;;) {
    const p = `+947${pick(['0', '1', '2', '4', '5', '6', '7', '8'])}555${String(between(0, 9999)).padStart(4, '0')}`;
    if (!usedPhones.has(p)) {
      usedPhones.add(p);
      return p;
    }
  }
}

// ---------- what doctors see ----------
type Med = {
  name: string;
  strength?: string;
  form?: string;
  dose: string;
  frequency: string;
  duration?: string;
  quantity?: string;
  instructions?: string;
  cents: number;
};
type Case = {
  complaint: string;
  history: string;
  exam: string;
  assessment: string;
  plan: string;
  follow?: string;
  meds: Med[];
  tests?: string[];
  procedure?: string;
  fever?: boolean;
  bp?: [number, number];
  certificate?: number;
};
const PARA = {
  name: 'Paracetamol',
  strength: '500 mg',
  form: 'Tablet',
  dose: '2 tablets',
  frequency: 'Three times a day',
  duration: '3 days',
  quantity: '18',
  instructions: 'After meals',
  cents: 9000,
};
const ADULT: Case[] = [
  {
    complaint: 'Fever and body aches for 2 days',
    history: 'Fever up to 38.6 °C, headache, no bleeding, eating and drinking well.',
    exam: 'Alert, not dehydrated. Throat mildly red. Chest clear.',
    assessment: 'Viral fever',
    plan: 'Rest, plenty of fluids. Full blood count to exclude dengue.',
    follow: 'Come back in 2 days, or at once if bleeding, vomiting or tummy pain.',
    meds: [PARA],
    tests: ['FBC'],
    fever: true,
    certificate: 0.4,
  },
  {
    complaint: 'Cough and runny nose for 4 days',
    history: 'Dry cough, blocked nose, mild sore throat. No breathlessness.',
    exam: 'Throat red, no exudate. Chest clear.',
    assessment: 'Upper respiratory tract infection',
    plan: 'Steam inhalation, warm fluids.',
    meds: [
      PARA,
      { name: 'Cetirizine', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'At night', duration: '5 days', quantity: '5', cents: 5000 },
    ],
  },
  {
    complaint: 'Burning pain in the upper tummy',
    history: 'Pain worse when hungry for 2 weeks. Irregular meals. No vomiting of blood.',
    exam: 'Mild tenderness in the upper abdomen. No guarding.',
    assessment: 'Gastritis',
    plan: 'Regular meals, avoid spicy food and painkillers like ibuprofen.',
    meds: [
      {
        name: 'Omeprazole',
        strength: '20 mg',
        form: 'Capsule',
        dose: '1 capsule',
        frequency: 'Twice a day',
        duration: '14 days',
        quantity: '28',
        instructions: 'Before meals',
        cents: 42000,
      },
    ],
  },
  {
    complaint: 'Lower back pain after lifting',
    history: 'Started 3 days ago. No numbness or weakness in the legs.',
    exam: 'Tender lower back muscles. Straight leg raise normal.',
    assessment: 'Mechanical low back pain',
    plan: 'Warm compress, gentle stretching, avoid lifting for a week.',
    meds: [
      {
        name: 'Diclofenac',
        strength: '50 mg',
        form: 'Tablet',
        dose: '1 tablet',
        frequency: 'Twice a day',
        duration: '5 days',
        quantity: '10',
        instructions: 'After meals',
        cents: 12000,
      },
    ],
    procedure: chance(0.3) ? 'injection' : undefined,
  },
  {
    complaint: 'Burning when passing urine',
    history: 'Two days of burning and frequency. No fever or loin pain.',
    exam: 'Mild tenderness above the pubic bone.',
    assessment: 'Lower urinary tract infection',
    plan: 'Drink plenty of water. Urine full report.',
    meds: [
      {
        name: 'Nitrofurantoin',
        strength: '100 mg',
        form: 'Capsule',
        dose: '1 capsule',
        frequency: 'Twice a day',
        duration: '5 days',
        quantity: '10',
        cents: 30000,
      },
    ],
    tests: ['LAB'],
  },
  {
    complaint: 'Itchy rash on both arms',
    history: 'Started after using a new soap. No breathing trouble.',
    exam: 'Red itchy patches on both forearms.',
    assessment: 'Contact dermatitis',
    plan: 'Stop the new soap.',
    meds: [
      {
        name: 'Hydrocortisone cream',
        strength: '1%',
        form: 'Cream',
        dose: 'Thin layer',
        frequency: 'Twice a day',
        duration: '7 days',
        quantity: '1 tube',
        cents: 38000,
      },
      { name: 'Cetirizine', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: 'At night', duration: '7 days', quantity: '7', cents: 7000 },
    ],
  },
  {
    complaint: 'Cut on the left hand',
    history: 'Cut by a kitchen knife this morning. Tetanus injection 3 years ago.',
    exam: '2 cm clean cut on the palm. Movement and feeling normal.',
    assessment: 'Superficial laceration',
    plan: 'Cleaned and dressed. Keep dry.',
    follow: 'Dressing change in 2 days.',
    meds: [PARA],
    procedure: 'dressing',
  },
  {
    complaint: 'Headache for a week',
    history: 'Band-like headache, worse at the end of the work day. Long hours at a computer.',
    exam: 'BP normal. No neck stiffness. Eyes normal.',
    assessment: 'Tension-type headache',
    plan: 'Regular breaks, water, sleep. Eye check if it continues.',
    meds: [PARA],
  },
];
const CHILD: Case[] = [
  {
    complaint: 'Fever and not eating since yesterday',
    history: 'Fever 38.5 °C, playful between fevers, passing urine well.',
    exam: 'Active, well hydrated. Ears and throat normal. Chest clear.',
    assessment: 'Viral fever',
    plan: 'Paracetamol syrup by weight, fluids. Watch for warning signs.',
    follow: 'Come back if fever lasts more than 3 days.',
    meds: [
      {
        name: 'Paracetamol syrup',
        strength: '120 mg/5 ml',
        form: 'Syrup',
        dose: '7.5 ml',
        frequency: 'Every 6 hours when needed',
        duration: '3 days',
        quantity: '1 bottle',
        cents: 18000,
      },
    ],
    fever: true,
  },
  {
    complaint: 'Wheezing and cough at night',
    history: 'Known to wheeze with colds. Breathless last night, no blue lips.',
    exam: 'Mild wheeze both sides. Oxygen 96%.',
    assessment: 'Mild asthma attack',
    plan: 'Nebulised in the clinic, improved. Inhaler with spacer taught.',
    meds: [
      {
        name: 'Salbutamol inhaler',
        strength: '100 mcg',
        form: 'Inhaler',
        dose: '2 puffs with spacer',
        frequency: 'Every 4 hours when needed',
        duration: '7 days',
        quantity: '1',
        cents: 65000,
      },
    ],
    procedure: 'nebulise',
  },
  {
    complaint: 'Loose motions and vomiting',
    history: 'Five watery stools since morning, vomited twice. Still drinking.',
    exam: 'Mildly dry lips, otherwise well. Tummy soft.',
    assessment: 'Acute gastroenteritis, mild dehydration',
    plan: 'Oral rehydration solution little and often.',
    follow: 'Return at once if drowsy or not passing urine.',
    meds: [
      {
        name: 'Oral rehydration salts',
        form: 'Sachet',
        dose: '1 sachet in 1 litre of water',
        frequency: 'Sips after each loose motion',
        duration: '3 days',
        quantity: '6 sachets',
        cents: 24000,
      },
      {
        name: 'Zinc',
        strength: '20 mg',
        form: 'Dispersible tablet',
        dose: '1 tablet',
        frequency: 'Once a day',
        duration: '10 days',
        quantity: '10',
        cents: 15000,
      },
    ],
  },
  {
    complaint: 'Ear pain since last night',
    history: 'Crying with ear pain after a cold.',
    exam: 'Right ear drum red and bulging.',
    assessment: 'Acute otitis media',
    plan: 'Antibiotic and pain relief.',
    meds: [
      {
        name: 'Amoxicillin syrup',
        strength: '250 mg/5 ml',
        form: 'Syrup',
        dose: '5 ml',
        frequency: 'Three times a day',
        duration: '7 days',
        quantity: '1 bottle',
        cents: 32000,
      },
    ],
  },
  {
    complaint: 'Routine check and vaccine advice',
    history: 'Growing well, eating well.',
    exam: 'Weight and height on the expected curve.',
    assessment: 'Healthy child',
    plan: 'Vaccines up to date. Diet advice given.',
    meds: [],
  },
];
const CHRONIC: Case[] = [
  {
    complaint: 'Review of blood pressure',
    history: 'On amlodipine. No chest pain or headaches. Takes tablets daily.',
    exam: 'Heart sounds normal. No ankle swelling.',
    assessment: 'Hypertension, controlled',
    plan: 'Continue tablets. Less salt, daily walk.',
    follow: 'Review in 1 month.',
    meds: [
      { name: 'Amlodipine', strength: '5 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once a day', duration: '30 days', quantity: '30', cents: 45000 },
    ],
    bp: [132, 84],
  },
  {
    complaint: 'Diabetes review',
    history: 'On metformin. Fasting sugar at home 130 to 150. No foot problems.',
    exam: 'Feet: pulses and feeling normal.',
    assessment: 'Type 2 diabetes',
    plan: 'Continue metformin. Fasting blood sugar today.',
    follow: 'Review in 1 month with results.',
    meds: [
      {
        name: 'Metformin',
        strength: '500 mg',
        form: 'Tablet',
        dose: '1 tablet',
        frequency: 'Twice a day',
        duration: '30 days',
        quantity: '60',
        instructions: 'With meals',
        cents: 54000,
      },
    ],
    tests: ['FBS'],
    bp: [128, 80],
  },
  {
    complaint: 'Blood pressure and cholesterol review',
    history: 'Brings lipid report: LDL high. Smokes 5 a day.',
    exam: 'BP raised today.',
    assessment: 'Hypertension with high cholesterol',
    plan: 'Start atorvastatin. Advised to stop smoking. ECG done.',
    follow: 'Review in 6 weeks.',
    meds: [
      { name: 'Losartan', strength: '50 mg', form: 'Tablet', dose: '1 tablet', frequency: 'Once a day', duration: '30 days', quantity: '30', cents: 60000 },
      { name: 'Atorvastatin', strength: '20 mg', form: 'Tablet', dose: '1 tablet', frequency: 'At night', duration: '30 days', quantity: '30', cents: 75000 },
    ],
    tests: ['ECG', 'LIPID'],
    bp: [148, 94],
  },
  {
    complaint: 'Thyroid review',
    history: 'On thyroxine. Feels well, weight steady.',
    exam: 'No neck swelling.',
    assessment: 'Hypothyroidism, stable',
    plan: 'Continue same dose.',
    follow: 'Review in 3 months.',
    meds: [
      {
        name: 'Levothyroxine',
        strength: '50 mcg',
        form: 'Tablet',
        dose: '1 tablet',
        frequency: 'Every morning',
        duration: '30 days',
        quantity: '30',
        instructions: 'Empty stomach',
        cents: 40000,
      },
    ],
  },
];

// ---------- database helpers ----------
let c: pg.Client;
async function put(table: string, rows: Record<string, unknown>[], schema = 'platform') {
  if (!rows.length) return;
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  for (let i = 0; i < rows.length; i += 400) {
    const part = rows.slice(i, i + 400);
    const values: unknown[] = [];
    const groups = part.map((r) => `(${columns.map((k) => (k in r ? `$${values.push(r[k] ?? null)}` : 'DEFAULT')).join(',')})`);
    await c.query(`INSERT INTO "${schema}"."${table}" (${columns.map((k) => `"${k}"`).join(',')}) VALUES ${groups.join(',')}`, values);
  }
}

async function wipe() {
  const users = (await c.query(`SELECT id FROM platform.users WHERE split_part(email, '@', 2) = ANY($1)`, [DOMAINS])).rows.map((r) => r.id);
  const tenants = (await c.query('SELECT DISTINCT m.tenant_id FROM platform.memberships m WHERE m.user_id = ANY($1)', [users])).rows.map((r) => r.tenant_id);
  for (const t of (await c.query('SELECT id, schema_name FROM platform.tenants WHERE id = ANY($1)', [tenants])).rows) {
    await c.query(`DROP SCHEMA IF EXISTS "${t.schema_name}" CASCADE`);
    await c.query('DELETE FROM platform.registrations WHERE tenant_id = $1', [t.id]);
    await c.query('DELETE FROM platform.sms_jobs WHERE tenant_id = $1', [t.id]);
    await c.query('DELETE FROM platform.tenants WHERE id = $1', [t.id]);
  }
  await c.query(`DELETE FROM platform.registrations WHERE split_part(email, '@', 2) = ANY($1)`, [DOMAINS]);
  await c.query('DELETE FROM platform.staff_invitations WHERE created_by = ANY($1)', [users]);
  await c.query('UPDATE platform.registrations SET reviewed_by = NULL WHERE reviewed_by = ANY($1)', [users]);
  await c.query('UPDATE platform.backups SET requested_by = NULL WHERE requested_by = ANY($1)', [users]);
  await c.query('UPDATE platform.password_resets SET created_by = NULL WHERE created_by = ANY($1)', [users]);
  await c.query('DELETE FROM platform.users WHERE id = ANY($1)', [users]);
  console.log(`Removed the earlier sample: ${tenants.length} clinics, ${users.length} accounts.`);
}

// ---------- the clinic ----------
type Doc = {
  id: string;
  user: string;
  name: string;
  specialist: boolean;
  kind: 'adult' | 'child' | 'chronic';
  slots: [number, string, string, number, number][];
};
type Pat = { id: string; age: number; sex: 'MALE' | 'FEMALE'; since: string; phone: string | null; contact: string | null; chronic: number; allergic: boolean };
type Ctx = ClinicUser & { schema: string };

async function main() {
  c = new pg.Client({ connectionString: OWNER });
  await c.connect();
  const exists = (await c.query(`SELECT 1 FROM platform.users WHERE split_part(email, '@', 2) = ANY($1) LIMIT 1`, [DOMAINS])).rowCount;
  if (exists && !process.argv.includes('--fresh')) throw new Error('Sample data is already here. Run: npm run seed -- --fresh');
  if (exists) await wipe();

  const password = `Clinic-${randomBytes(3).toString('hex')}-2026!`;
  const hash = await hashPassword(password);
  const account = async (name: string, email: string) =>
    (
      await c.query('INSERT INTO platform.users (name, email, password_hash, terms_version, terms_accepted_at) VALUES ($1, $2, $3, $4, now()) RETURNING id', [
        name,
        email,
        hash,
        '2026-12-01',
      ])
    ).rows[0].id as string;

  const admin = await account('Dilshan Wijeratne', `admin@${at$('drcliniq')}`);
  await c.query('INSERT INTO platform.admins (user_id) VALUES ($1)', [admin]);
  await c.query(`UPDATE platform.sms_gateway SET mode = 'PRACTICE', unit_cost = 0.60`);

  const register = async (clinic: string, owner: string, email: string, mobile: string, address: string, daysAgo: number) =>
    (
      await c.query(
        `INSERT INTO platform.registrations (clinic_name, owner_name, email, mobile, address, password_hash, terms_version, created_at) VALUES ($1, $2, $3, $4, $5, $6, '2026-12-01', now() - make_interval(days => $7)) RETURNING id`,
        [clinic, owner, email, mobile, address, hash, daysAgo],
      )
    ).rows[0].id as string;
  const open = async (regId: string, label: string): Promise<Ctx> => {
    await approveRegistration(regId, admin);
    const t = (
      await c.query(
        'SELECT t.id, t.schema_name, t.clinic_name, m.user_id, u.name FROM platform.registrations r JOIN platform.tenants t ON t.id = r.tenant_id JOIN platform.memberships m ON m.tenant_id = t.id JOIN platform.users u ON u.id = m.user_id WHERE r.id = $1',
        [regId],
      )
    ).rows[0];
    await c.query('UPDATE platform.tenants SET sms_enabled = true, created_at = now() - interval $$120 days$$ WHERE id = $1', [t.id]);
    console.log(`Opened ${label}`);
    return {
      sessionId: '',
      userId: t.user_id,
      name: t.name,
      email: '',
      mfaState: 'DONE',
      role: 'MANAGER',
      tenantId: t.id,
      clinicName: t.clinic_name,
      schema: t.schema_name,
    };
  };

  const r1 = await register('Riverside Family Clinic', 'Ishara Perera', `ishara@${at$('riverside')}`, '+94775550101', '24 Peradeniya Road, Kandy', 125);
  const boss = await open(r1, 'Riverside Family Clinic');
  const r2 = await register('Lotus Dispensary', 'Ruwini Samarakoon', `ruwini@${at$('lotus')}`, '+94715550202', '7 Matara Road, Galle', 60);
  const lotus = await open(r2, 'Lotus Dispensary');
  await register('Hillside Medical Centre', 'Nalaka Gunasekara', `nalaka@${at$('hillside')}`, '+94765550303', '15 Badulla Road, Bandarawela', 1);
  const bad = await register('Sunrise Health Point', 'Test Person', `test@${at$('sunrise')}`, '+94705550404', 'No address', 9);
  await rejectRegistration(bad, admin, 'Details could not be confirmed by phone.');

  await setUp(boss, password, hash, account, true);
  await setUp(lotus, password, hash, account, false);
  await c.end();
  return password;
}

async function setUp(boss: Ctx, password: string, hash: string, account: (n: string, e: string) => Promise<string>, big: boolean) {
  void password;
  void hash;
  const domain = big ? at$('riverside') : at$('lotus');
  const S = `"${boss.schema}"`;
  const s0 = await readSettings(boss);
  await saveClinicDetails(boss, {
    displayName: boss.clinicName,
    address: big ? '24 Peradeniya Road\nKandy 20000' : '7 Matara Road\nGalle 80000',
    contact: big ? '081 222 5544 / 077 555 0101' : '091 223 4455',
    version: s0.version,
  });
  const s1 = await readSettings(boss);
  await savePatientNotice(boss, { privacyContact: `${boss.name}, manager`, recordsKept: 'At least 10 years after your last visit.', version: s1.version });
  await c.query(`UPDATE ${S}.billing_settings SET receipt_footer = $1`, ['Thank you. Get well soon. Please keep this receipt.']);
  await c.query(`UPDATE ${S}.notification_settings SET enabled = true, approaching_threshold = 3`);

  // Staff
  const join = async (name: string, email: string, role: string, active = true) => {
    const id = await account(name, email);
    await c.query('INSERT INTO platform.memberships (tenant_id, user_id, role, active, created_at) VALUES ($1, $2, $3, $4, now() - interval $$100 days$$)', [
      boss.tenantId,
      id,
      role,
      active,
    ]);
    return id;
  };
  const desk = await join(big ? 'Tharushi Fernando' : 'Sanduni Weerasinghe', `reception@${domain}`, 'RECEPTIONIST');
  const till = await join(big ? 'Nadeeka Silva' : 'Chamari Peiris', `cashier@${domain}`, 'CASHIER');
  const people = { boss: boss.userId, desk, till, desk2: desk, oldTill: till };
  if (big) {
    people.desk2 = await join('Kavya Rajan', `reception2@${domain}`, 'RECEPTIONIST');
    people.oldTill = await join('Kasun Bandara', `kasun@${domain}`, 'CASHIER', false);
    await invite(boss, { email: `new.cashier@${domain}`, role: 'CASHIER' });
  }

  // Prices
  const prices = new Map((await listServices(boss)).map((s) => [s.code, s.id]));
  if (big)
    for (const [code, name, price, category] of [
      ['FBC', 'Full blood count', '900', 'LAB'],
      ['FBS', 'Fasting blood sugar', '400', 'LAB'],
      ['LIPID', 'Lipid profile', '1800', 'LAB'],
      ['ECG', 'ECG', '1200', 'LAB'],
      ['NEB', 'Nebulisation', '600', 'PROCEDURE'],
    ] as const)
      prices.set(code, await addService(boss, serviceRule.parse({ name, price, category, code })));
  const priceOf = {
    DOC_CONSULT: 150000,
    CLINIC_FEE: 50000,
    FBC: 90000,
    FBS: 40000,
    LIPID: 180000,
    ECG: 120000,
    LAB: 120000,
    NEB: 60000,
    NURSING_PROCEDURE: 75000,
    MEDICAL_CERTIFICATE: 50000,
  } as Record<string, number>;

  // Doctors
  const [specs, quals] = await Promise.all([catalog('specialization'), catalog('qualification')]);
  const spec = (n: string) => specs.find((s) => s.name === n)?.id;
  const qual = (n: string) => quals.find((q) => q.name === n)?.id;
  const docs: Doc[] = [];
  const team = big
    ? ([
        [
          'Ruwan Silva',
          'Dr Ruwan Silva',
          'Family Medicine',
          'Diploma in Family Medicine',
          '24518',
          false,
          'adult',
          [
            [1, '17:00', '20:00', 20, 9],
            [2, '17:00', '20:00', 20, 9],
            [3, '17:00', '20:00', 20, 9],
            [4, '17:00', '20:00', 20, 9],
            [5, '17:00', '20:00', 20, 9],
            [6, '09:00', '12:00', 20, 9],
          ],
        ],
        [
          'Amali Dias',
          'Dr Amali Dias',
          'Pediatrics',
          'DCH',
          '31207',
          true,
          'child',
          [
            [2, '15:30', '18:00', 15, 10],
            [4, '15:30', '18:00', 15, 10],
            [6, '14:00', '16:30', 15, 10],
          ],
        ],
        [
          'Mohamed Faiz',
          'Dr Mohamed Faiz',
          'Internal Medicine',
          'MRCP',
          '19863',
          true,
          'chronic',
          [
            [1, '08:30', '11:30', 18, 10],
            [3, '08:30', '11:30', 18, 10],
            [5, '08:30', '11:30', 18, 10],
          ],
        ],
        ['Priya Nadarajah', 'Dr Priya Nadarajah', 'Dermatology', 'MD', '', true, 'adult', [[6, '10:00', '12:00', 12, 10]]],
      ] as const)
    : ([
        [
          'Saman Kulathunga',
          'Dr Saman Kulathunga',
          'General Practitioner',
          'MBBS',
          '28844',
          false,
          'adult',
          [
            [1, '17:30', '20:00', 18, 8],
            [3, '17:30', '20:00', 18, 8],
            [5, '17:30', '20:00', 18, 8],
          ],
        ],
      ] as const);
  for (const [i, [full, shown, sp, q, council, specialist, kind, slots]] of team.entries()) {
    const id = await createDoctor(
      boss,
      doctorRule.parse({
        fullName: full,
        displayName: shown,
        specializationId: spec(sp),
        qualificationId: qual(q),
        contactNumber: `07${7 - (i % 3)}555${String(1100 + i)}`,
        email: `${full.split(' ')[0]?.toLowerCase()}@${domain}`,
        councilNumber: council,
      }),
    );
    const login = i === 3 ? 'doctor.pending' : `doctor${i ? i + 1 : ''}`;
    const user = await account(shown, `${login}@${domain}`);
    await c.query('INSERT INTO platform.memberships (tenant_id, user_id, role) VALUES ($1, $2, $3)', [boss.tenantId, user, 'DOCTOR']);
    await c.query(`INSERT INTO ${S}.doctor_user_links (id, doctor_id, user_id) VALUES ($1, $2, $3)`, [randomUUID(), id, user]);
    if (council) await reviewCredentials(boss, id, 'VERIFIED');
    await c.query(`UPDATE ${S}.doctors SET created_at = now() - make_interval(days => $2) WHERE id = $1`, [id, council ? 400 : 12]);
    docs.push({ id, user, name: shown, specialist, kind, slots: slots as unknown as Doc['slots'] });
  }

  // Patients, registered over the last few years
  const day = today();
  // SEED_DAYS and SEED_PATIENTS make a much larger clinic, for measuring speed.
  const historyDays = big ? Number(process.env.SEED_DAYS) || 92 : 30;
  const pats: Pat[] = [];
  const patientRows: Record<string, unknown>[] = [];
  const contactRows: Record<string, unknown>[] = [];
  const total = big ? Number(process.env.SEED_PATIENTS) || 460 : 80;
  let family: { surname: string; phone: string; address: string; left: number } | null = null;
  for (let n = 1; n <= total; n++) {
    const id = randomUUID();
    const child = chance(0.22);
    const age = child ? between(0, 13) : chance(0.3) ? between(55, 84) : between(16, 54);
    const sex = chance(0.52) ? 'FEMALE' : 'MALE';
    // Families share a surname, a phone and a home.
    if (!family || family.left <= 0)
      family = chance(0.35) ? { surname: pick(SINHALA_S), phone: phone(), address: `${between(3, 240)}, ${pick(PLACES)}`, left: between(2, 4) } : null;
    const p = family ? { name: `${pick(sex === 'MALE' ? SINHALA_M : SINHALA_F)} ${family.surname}`, sex } : person(sex);
    if (family) family.left--;
    const sinceDays = chance(0.72) ? between(historyDays + 5, 1100) : between(1, historyDays);
    const since = addDays(day, -sinceDays);
    const exact = chance(0.7);
    const birth = addDays(day, -(age * 365 + between(0, 364)));
    const noPhone = !child && !family && chance(0.03);
    const mine = noPhone ? null : family && !child ? family.phone : child ? null : phone();
    patientRows.push({
      id,
      patient_number: `PAT-${pad(n)}`,
      full_name: p.name,
      preferred_name: chance(0.08) ? p.name.split(' ')[0] : null,
      date_of_birth: exact ? birth : null,
      approximate_age_years: exact ? null : age,
      age_recorded_on: exact ? null : since,
      sex,
      address: chance(0.85) ? (family?.address ?? `${between(3, 240)}, ${pick(PLACES)}`) : null,
      contact_exception_reason: noPhone ? 'Does not have a phone' : null,
      created_at: new Date(`${since}T0${between(8, 9)}:${between(10, 59)}:00+05:30`),
      created_by: pick([people.desk, people.desk2, boss.userId]),
    });
    let contact: string | null = null;
    let reach: string | null = null;
    if (child) {
      const guardian = person(chance(0.7) ? 'FEMALE' : 'MALE', family?.surname);
      reach = family?.phone ?? phone();
      contact = randomUUID();
      contactRows.push({
        id: contact,
        patient_id: id,
        contact_type: 'GUARDIAN_MOBILE',
        display_value: showPhone(reach),
        normalized_value: reach,
        contact_person_name: guardian.name,
        relationship: guardian.sex === 'FEMALE' ? 'Mother' : 'Father',
        is_primary: true,
      });
    } else if (mine) {
      reach = mine;
      contact = randomUUID();
      contactRows.push({ id: contact, patient_id: id, contact_type: 'MOBILE', display_value: showPhone(mine), normalized_value: mine, is_primary: true });
      const line = between(1000, 9999);
      if (chance(0.08))
        contactRows.push({
          id: randomUUID(),
          patient_id: id,
          contact_type: 'LANDLINE',
          display_value: `081 222 ${line}`,
          normalized_value: `+9481222${line}`,
          is_primary: false,
        });
    }
    const chronic = !child && age >= 40 && chance(big ? 0.28 : 0) ? between(0, CHRONIC.length - 1) : -1;
    pats.push({ id, age, sex, since, phone: reach, contact, chronic, allergic: chance(0.07) });
  }
  // A few closed records, as happens over time.
  for (const p of patientRows.slice(5, 8))
    Object.assign(p, { status: 'INACTIVE', deactivated_at: new Date(), deactivated_by: boss.userId, deactivation_reason: 'Moved abroad' });
  const closed = new Set(patientRows.filter((r) => r.status === 'INACTIVE').map((r) => r.id as string));
  await put('patients', patientRows, boss.schema);
  await put('patient_contacts', contactRows, boss.schema);
  await c.query(`UPDATE ${S}.patient_reg_seq SET value = $1`, [total]);
  // Each person has a usual doctor: children see the children's doctor, long-term conditions the physician.
  const usual = new Map<string, Doc | undefined>();
  const find = (kind: Doc['kind']) => docs.find((d) => d.kind === kind) ?? docs.find((d) => d.kind === 'adult');
  for (const p of pats)
    usual.set(
      p.id,
      p.age < 14 ? docs.find((d) => d.kind === 'child') : (p.chronic >= 0 && chance(0.9)) || (p.age >= 35 && chance(0.3)) ? find('chronic') : find('adult'),
    );
  const doctorFor = (p: Pat): Doc | undefined => usual.get(p.id);

  // Allergies and long-term notes
  const allergyRows: Record<string, unknown>[] = [];
  const statusRows: Record<string, unknown>[] = [];
  const historyRows: Record<string, unknown>[] = [];
  const firstDoc = docs[0] as Doc;
  for (const p of pats) {
    const d = (doctorFor(p) ?? firstDoc).user;
    if (p.allergic) {
      allergyRows.push({
        id: randomUUID(),
        patient_id: p.id,
        ...pick([
          { substance: 'Penicillin', reaction: 'Rash and swelling', severity: 'SEVERE' },
          { substance: 'Sulfa drugs', reaction: 'Itchy rash', severity: 'MODERATE' },
          { substance: 'Ibuprofen', reaction: 'Wheezing', severity: 'MODERATE' },
          { substance: 'Seafood', reaction: 'Hives', severity: 'MILD' },
        ]),
        information_source: 'Patient',
        recorded_by: d,
      });
      statusRows.push({ patient_id: p.id, status: 'ALLERGIES_RECORDED', confirmed_by: d, confirmed_at: new Date() });
    } else if (chance(0.75)) statusRows.push({ patient_id: p.id, status: 'NO_KNOWN_ALLERGIES', confirmed_by: d, confirmed_at: new Date() });
    if (p.chronic >= 0)
      historyRows.push({
        id: randomUUID(),
        patient_id: p.id,
        category: 'CONDITION',
        summary: ['High blood pressure since 2019', 'Type 2 diabetes since 2021', 'High blood pressure and high cholesterol', 'Underactive thyroid since 2018'][
          p.chronic
        ],
        recorded_by: (docs.find((x) => x.kind === 'chronic') ?? firstDoc).user,
      });
  }
  await put('patient_allergies', allergyRows, boss.schema);
  await put('patient_allergy_status', statusRows, boss.schema);
  await put('patient_medical_history', historyRows, boss.schema);

  // ---------- three months that already happened ----------
  const rows: Record<string, Record<string, unknown>[]> = {};
  const add = (table: string, row: Record<string, unknown>) => {
    rows[table] ??= [];
    rows[table].push(row);
  };
  let apt = 0;
  let inv = 0;
  let rct = 0;
  let cn = 0;
  let rf = 0;
  const issue: string[] = [];
  const nowMs = Date.now();
  const lastSeen = new Map<string, string>();
  const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
  const sickDay = addDays(day, -between(20, 40));
  const smsFor = (aptId: string, p: Pat, sessionId: string, event: string, when: Date, ok = true) => {
    if (!p.phone || !p.contact) return;
    add('notification_outbox', {
      id: randomUUID(),
      appointment_id: aptId,
      session_id: sessionId,
      patient_id: p.id,
      contact_id: p.contact,
      event_type: event,
      recipient_masked: maskPhone(p.phone),
      recipient_e164_hash: createHash('sha256').update(`${boss.tenantId}:${p.phone}`).digest('hex'),
      status: ok ? 'SUBMITTED' : 'FAILED',
      attempts: ok ? 1 : 5,
      provider_name: 'practice',
      provider_message_id: ok ? `practice-${randomUUID()}` : null,
      error_category: ok ? null : 'INVALID_NUMBER',
      estimated_cost: 0.6,
      dedupe_key: `SEED:${event}:${aptId}`,
      created_at: when,
      updated_at: when,
      submitted_at: ok ? minutes(when, 1) : null,
      finalized_at: minutes(when, 1),
    });
  };

  for (let back = historyDays; back >= 0; back--) {
    const date = addDays(day, -back);
    const dow = weekday(date);
    for (const d of docs) {
      if (d.name.includes('Priya')) continue;
      for (const [wd, start, end, cap, each] of d.slots) {
        if (wd !== dow) continue;
        const startAt = at(date, start);
        const endAt = at(date, end);
        // Today only keeps sessions that are already over; the rest is made below, the way staff would.
        if (endAt.getTime() > nowMs - 30 * 60_000) continue;
        // The family doctor's session today is the live one made below.
        if (big && back === 0 && d === firstDoc) continue;
        const sid = randomUUID();
        const cancelled = date === sickDay && d === firstDoc;
        add('consultation_sessions', {
          id: sid,
          doctor_id: d.id,
          local_date: date,
          start_at: startAt,
          end_at: endAt,
          capacity: cap,
          expected_duration_minutes: each,
          status: cancelled ? 'CANCELLED' : 'CLOSED',
          location: d.kind === 'child' ? 'Room 2' : 'Room 1',
          cancellation_reason: cancelled ? 'Doctor is unwell' : null,
          cancelled_at: cancelled ? minutes(startAt, -240) : null,
          cancelled_by: cancelled ? boss.userId : null,
          created_by: boss.userId,
          created_at: minutes(startAt, -30 * 24 * 60),
          updated_at: endAt,
        });
        // Busier on Mondays and Saturdays, quieter in the middle of the week.
        const busy = dow === 1 || dow === 6 ? 0.85 : 0.65;
        const want = Math.min(cap, Math.max(3, Math.round(cap * (busy + (rnd() - 0.5) * 0.35))));
        const chosen = new Set<string>();
        const pool = pats.filter((p) => p.since <= date && !closed.has(p.id) && doctorFor(p) === d);
        let q = 0;
        let clock = startAt;
        let entries = 0;
        for (let tries = 0; q < want && tries < want * 6; tries++) {
          const p = pick(pool.length ? pool : pats);
          if (chosen.has(p.id)) continue;
          // People with a long-term condition come about monthly; others now and then.
          const last = lastSeen.get(p.id);
          if (last && addDays(last, p.chronic >= 0 ? 24 : 10) > date) continue;
          chosen.add(p.id);
          q++;
          const aid = randomUUID();
          apt++;
          const walkIn = chance(0.3);
          const booked = walkIn ? minutes(startAt, -between(0, 50)) : minutes(startAt, -between(60 * 6, 60 * 24 * 6));
          const fate = cancelled ? 'CANCELLED' : chance(0.05) ? 'CANCELLED' : chance(0.07) ? 'NO_SHOW' : 'SEEN';
          add('appointments', {
            id: aid,
            booking_reference: `APT-${pad(apt)}`,
            patient_id: p.id,
            session_id: sid,
            queue_number: q,
            booking_source: walkIn ? 'WALK_IN' : 'PHONE',
            status: fate === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED',
            cancellation_reason:
              fate === 'CANCELLED'
                ? cancelled
                  ? 'Session cancelled: Doctor is unwell'
                  : pick(['Patient called to cancel', 'Feeling better', 'Cannot come today'])
                : null,
            cancelled_at: fate === 'CANCELLED' ? (cancelled ? minutes(startAt, -240) : minutes(startAt, -between(30, 600))) : null,
            cancelled_by: fate === 'CANCELLED' ? people.desk : null,
            created_at: booked,
            updated_at: booked,
            created_by: walkIn ? people.desk : pick([people.desk, people.desk2]),
          });
          if (!walkIn) smsFor(aid, p, sid, 'BOOKING_CONFIRMATION', booked, chance(0.98));
          if (fate === 'CANCELLED') {
            if (cancelled) smsFor(aid, p, sid, 'CANCELLATION', minutes(startAt, -239));
            continue;
          }
          const qid = randomUUID();
          entries++;
          if (fate === 'NO_SHOW') {
            add('queue_entries', {
              id: qid,
              appointment_id: aid,
              session_id: sid,
              queue_number: q,
              state: 'NO_SHOW',
              no_show_at: endAt,
              created_at: booked,
              updated_at: endAt,
            });
            continue;
          }
          lastSeen.set(p.id, date);
          const arrived = minutes(startAt, Math.max(-25, (q - 1) * each - between(15, 40)));
          const called = new Date(Math.max(clock.getTime(), arrived.getTime() + 60_000));
          const started = minutes(called, between(1, 3));
          const finished = minutes(started, Math.max(4, Math.round(each * (0.6 + rnd() * 0.9))));
          clock = finished;
          add('queue_entries', {
            id: qid,
            appointment_id: aid,
            session_id: sid,
            queue_number: q,
            state: 'COMPLETED',
            checked_in_at: arrived,
            called_at: called,
            service_started_at: started,
            finished_at: finished,
            created_at: booked,
            updated_at: finished,
          });
          for (const [type, when] of [
            ['CHECKED_IN', arrived],
            ['CALLED', called],
            ['STARTED', started],
            ['FINISHED', finished],
          ] as const)
            add('queue_events', {
              session_id: sid,
              queue_entry_id: qid,
              appointment_id: aid,
              event_type: type,
              actor_id: type === 'CHECKED_IN' ? people.desk : d.user,
              created_at: when,
            });
          if (q === 4 && p.phone) smsFor(aid, p, sid, 'APPROACHING_TURN', minutes(called, -25));

          // The visit
          const cs = p.chronic >= 0 && d.kind === 'chronic' ? (CHRONIC[p.chronic] as Case) : pick(p.age < 14 ? CHILD : ADULT);
          const eid = randomUUID();
          add('clinical_encounters', {
            id: eid,
            appointment_id: aid,
            patient_id: p.id,
            doctor_id: d.id,
            session_id: sid,
            status: 'DRAFT',
            chief_complaint: cs.complaint,
            history_present_illness: cs.history,
            examination_findings: cs.exam,
            assessment: cs.assessment,
            treatment_plan: cs.plan,
            follow_up_instructions: cs.follow ?? null,
            created_by: d.user,
            signed_by: d.user,
            signed_at: finished,
            created_at: started,
            updated_at: finished,
          });
          if (chance(0.8))
            add('encounter_vitals', {
              id: randomUUID(),
              encounter_id: eid,
              systolic_mmhg: p.age < 14 ? null : (cs.bp?.[0] ?? between(108, 138)) + between(-8, 8),
              diastolic_mmhg: p.age < 14 ? null : (cs.bp?.[1] ?? between(68, 88)) + between(-5, 5),
              pulse_bpm: between(cs.fever ? 88 : 66, cs.fever ? 112 : 92),
              temperature_c: cs.fever ? (37.8 + rnd() * 1.2).toFixed(1) : (36.4 + rnd() * 0.6).toFixed(1),
              weight_kg: p.age < 14 ? (3.5 + p.age * 2.8 + rnd() * 3).toFixed(1) : (48 + rnd() * 35).toFixed(1),
              spo2_percent: between(95, 99),
              recorded_by: d.user,
              recorded_at: minutes(started, 1),
            });
          let rxId: string | null = null;
          if (cs.meds.length) {
            rxId = randomUUID();
            add('prescriptions', {
              id: rxId,
              encounter_id: eid,
              patient_id: p.id,
              doctor_id: d.id,
              status: 'DRAFT',
              created_by: d.user,
              signed_by: d.user,
              signed_at: finished,
              created_at: started,
              updated_at: finished,
            });
            for (const [i, m] of cs.meds.entries())
              add('prescription_items', {
                id: randomUUID(),
                prescription_id: rxId,
                sort_order: i + 1,
                medicine_name: m.name,
                strength: m.strength ?? null,
                dosage_form: m.form ?? null,
                dose: m.dose,
                frequency: m.frequency,
                duration: m.duration ?? null,
                quantity: m.quantity ?? null,
                instructions: m.instructions ?? null,
              });
          }

          // The bill
          const recent = back <= 3;
          if (recent && chance(0.06)) continue; // a few still waiting to pay
          const lines: [string, number, number][] = [
            ['DOC_CONSULT', d.specialist ? 250000 : 150000, 0],
            ['CLINIC_FEE', 50000, 0],
          ];
          const medsCents = cs.meds.reduce((a, m) => a + m.cents, 0);
          if (medsCents) lines.push(['MEDICINES', medsCents, 0]);
          for (const t of cs.tests ?? []) lines.push([t, priceOf[t] ?? 120000, 0]);
          if (cs.procedure) lines.push([cs.procedure === 'nebulise' ? 'NEB' : 'NURSING_PROCEDURE', cs.procedure === 'nebulise' ? 60000 : 75000, 0]);
          if (cs.certificate && chance(cs.certificate)) lines.push(['MEDICAL_CERTIFICATE', 50000, 0]);
          // Older people sometimes get the clinic fee off, given by the manager.
          if (p.age >= 70 && chance(0.4)) (lines[1] as [string, number, number])[2] = 50000;
          const valid = lines.filter(([code]) => prices.has(code));
          const subtotal = valid.reduce((a, [, cents]) => a + cents, 0);
          const discount = valid.reduce((a, [, , off]) => a + off, 0);
          const totalCents = subtotal - discount;
          const bid = randomUUID();
          if (chance(0.008)) {
            const vid = randomUUID();
            inv++;
            add('invoices', {
              id: vid,
              invoice_number: null,
              appointment_id: null,
              patient_id: pick(pats).id,
              status: 'DRAFT',
              subtotal: '1500.00',
              discount_total: '0.00',
              tax_total: '0.00',
              invoice_total: '1500.00',
              clinic_snapshot: '{}',
              created_by: people.till,
              created_at: minutes(finished, 1),
              updated_at: minutes(finished, 1),
              _number: `INV-${pad(inv)}`,
              _issued: minutes(finished, 1),
              _void: true,
            });
            add('invoice_items', {
              id: randomUUID(),
              invoice_id: vid,
              service_id: prices.get('DOC_CONSULT'),
              description: 'Doctor’s fee',
              quantity: 1,
              unit_price: '1500.00',
              discount: '0.00',
              tax_classification: 'EXEMPT',
              tax_amount: '0.00',
              line_total: '1500.00',
              position: 1,
            });
            issue.push(vid);
          }
          const voided = false;
          const billed = minutes(finished, between(2, 14));
          const cashier = back > 45 ? pick([people.till, people.oldTill]) : chance(0.85) ? people.till : boss.userId;
          inv++;
          add('invoices', {
            id: bid,
            invoice_number: null,
            appointment_id: voided ? null : aid,
            patient_id: p.id,
            status: 'DRAFT',
            subtotal: money(subtotal),
            discount_total: money(discount),
            tax_total: '0.00',
            invoice_total: money(totalCents),
            clinic_snapshot: JSON.stringify({
              name: boss.clinicName,
              address: big ? '24 Peradeniya Road\nKandy 20000' : '7 Matara Road\nGalle 80000',
              contact: big ? '081 222 5544 / 077 555 0101' : '091 223 4455',
              footer: 'Thank you. Get well soon. Please keep this receipt.',
              taxNo: null,
              taxInvoice: false,
            }),
            created_by: cashier,
            created_at: billed,
            updated_at: billed,
            _number: `INV-${pad(inv)}`,
            _issued: billed,
            _void: voided,
          });
          for (const [i, [code, cents, off]] of valid.entries())
            add('invoice_items', {
              id: randomUUID(),
              invoice_id: bid,
              service_id: prices.get(code),
              description:
                {
                  DOC_CONSULT: 'Doctor’s fee',
                  CLINIC_FEE: 'Clinic fee',
                  MEDICINES: 'Medicines',
                  FBC: 'Full blood count',
                  FBS: 'Fasting blood sugar',
                  LIPID: 'Lipid profile',
                  ECG: 'ECG',
                  LAB: 'Lab test',
                  NEB: 'Nebulisation',
                  NURSING_PROCEDURE: 'Dressing or injection',
                  MEDICAL_CERTIFICATE: 'Medical certificate',
                }[code] ?? code,
              quantity: 1,
              unit_price: money(cents),
              discount: money(off),
              tax_classification: 'EXEMPT',
              tax_amount: '0.00',
              line_total: money(cents - off),
              position: i + 1,
            });
          issue.push(bid);
          if (voided) continue;
          // Most pay at once. A few pay part, or later, or not yet.
          const fate2 = rnd();
          const method = fate2 < 0.68 ? 'CASH' : fate2 < 0.9 ? 'CARD_EXTERNAL' : 'BANK_TRANSFER';
          const unpaid = chance(0.025);
          const part = !unpaid && chance(0.02);
          if (unpaid) continue;
          const paid = part ? Math.round(totalCents / 200) * 100 : totalCents;
          const pay = (cents: number, when: Date, how: string) => {
            const id = randomUUID();
            rct++;
            add('payments', {
              id,
              payment_reference: `PAY-${pad(rct)}`,
              receipt_number: `RCT-${pad(rct)}`,
              invoice_id: bid,
              amount: money(cents),
              method: how,
              external_reference:
                how === 'CARD_EXTERNAL' ? `SLIP ${between(100000, 999999)}` : how === 'BANK_TRANSFER' ? `TRF${between(10000000, 99999999)}` : null,
              idempotency_key: `seed-${id}`,
              recorded_at: when,
              received_at: when,
              recorded_by: cashier,
            });
            return id;
          };
          const pid = pay(paid, minutes(billed, 1), method);
          if (part && back > 7) pay(totalCents - paid, minutes(billed, 60 * 24 * between(1, 5)), 'CASH');
          // Medicines not given, so money goes back, or the bill is reduced.
          if (!part && medsCents && chance(0.015)) {
            rf++;
            const id = randomUUID();
            add('payment_refunds', {
              id,
              refund_reference: `RCT-RF-${pad(rf)}`,
              payment_id: pid,
              amount: money(medsCents),
              method: 'CASH',
              reason: 'Medicine was out of stock',
              idempotency_key: `seed-${id}`,
              recorded_by: boss.userId,
              recorded_at: minutes(billed, 20),
            });
            cn++;
            const cid = randomUUID();
            add('invoice_credit_notes', {
              id: cid,
              credit_number: `CN-${pad(cn)}`,
              invoice_id: bid,
              amount: money(medsCents),
              reason: 'Medicine was out of stock',
              idempotency_key: `seed-${cid}`,
              issued_by: boss.userId,
              issued_at: minutes(billed, 19),
            });
          }
        }
        if (!cancelled) {
          add('queue_events', { session_id: sid, event_type: 'SESSION_CLOSED', actor_id: d.user, payload: JSON.stringify({ missed: 0 }), created_at: endAt });
        }
        add('_next', { sid, n: q + 1, entries });
      }
    }
  }

  // Written in the order the database's own rules expect: drafts first, then signed and issued.
  await c.query('BEGIN');
  await put('consultation_sessions', rows.consultation_sessions ?? [], boss.schema);
  for (const n of rows._next ?? []) await c.query(`UPDATE ${S}.consultation_sessions SET next_queue_number = $2 WHERE id = $1`, [n.sid, n.n]);
  await put('appointments', rows.appointments ?? [], boss.schema);
  await put('queue_entries', rows.queue_entries ?? [], boss.schema);
  await put('queue_events', rows.queue_events ?? [], boss.schema);
  await put('clinical_encounters', rows.clinical_encounters ?? [], boss.schema);
  await put('encounter_vitals', rows.encounter_vitals ?? [], boss.schema);
  await c.query(`UPDATE ${S}.clinical_encounters SET status = 'SIGNED'`);
  await put('prescriptions', rows.prescriptions ?? [], boss.schema);
  await put('prescription_items', rows.prescription_items ?? [], boss.schema);
  await c.query(`UPDATE ${S}.prescriptions SET status = 'SIGNED'`);
  const bills = rows.invoices ?? [];
  await put(
    'invoices',
    bills.map(({ _number, _issued, _void, ...b }) => b),
    boss.schema,
  );
  await put('invoice_items', rows.invoice_items ?? [], boss.schema);
  await c.query(
    `UPDATE ${S}.invoices i SET status = 'ISSUED', invoice_number = x.n, issued_at = x.t, issued_by = i.created_by FROM unnest($1::uuid[], $2::text[], $3::timestamptz[]) AS x(id, n, t) WHERE i.id = x.id`,
    [bills.map((b) => b.id), bills.map((b) => b._number), bills.map((b) => b._issued)],
  );
  const gone = bills.filter((b) => b._void);
  for (const b of gone)
    await c.query(
      `UPDATE ${S}.invoices SET status = 'VOIDED', voided_at = issued_at + interval '5 minutes', voided_by = $2, void_reason = 'Wrong patient selected' WHERE id = $1`,
      [b.id, boss.userId],
    );
  await put('payments', rows.payments ?? [], boss.schema);
  await put('invoice_credit_notes', rows.invoice_credit_notes ?? [], boss.schema);
  await put('payment_refunds', rows.payment_refunds ?? [], boss.schema);
  await put('notification_outbox', rows.notification_outbox ?? [], boss.schema);
  await c.query(`UPDATE ${S}.appointment_reg_seq SET value = $1`, [apt]);
  await c.query(`UPDATE ${S}.billing_sequences SET invoice_seq = $1, receipt_seq = $2, payment_seq = $2, credit_seq = $3, refund_seq = $4`, [inv, rct, cn, rf]);
  await c.query('COMMIT');
  console.log(`  ${boss.clinicName}: ${rows.consultation_sessions?.length ?? 0} past sessions, ${apt} bookings, ${inv} bills`);

  // ---------- from now on, done through the app itself ----------
  const ctx = (userId: string, role: ClinicUser['role']): ClinicUser => ({ ...boss, userId, role });
  const reception = ctx(people.desk, 'RECEPTIONIST');
  const cashier = ctx(people.till, 'CASHIER');
  for (const d of docs)
    for (const [wd, start, end, cap, each] of d.slots)
      await createSchedule(
        boss,
        scheduleRule.parse({
          doctorId: d.id,
          days: [String(wd)],
          startTime: start,
          endTime: end,
          capacity: String(cap),
          minutesEach: String(each),
          from: addDays(day, 1),
          until: '',
          horizon: '60',
        }),
      );
  const free = pats.filter((p) => !closed.has(p.id));
  const restedSince = (p: Pat) => (lastSeen.get(p.id) ?? '0000') < addDays(day, -14);
  const book = async (sessionId: string, p: Pat, source: 'PHONE' | 'WALK_IN' = 'PHONE') =>
    createBooking(reception, { patientId: p.id, sessionId, source, notes: null, key: randomUUID() }).catch(() => null);

  if (big) {
    // A session running now: some seen and paid, one with the doctor, people waiting.
    const d = firstDoc;
    const nowLocal = new Date();
    const live = randomUUID();
    const close = Math.min(nowLocal.getTime() + 150 * 60_000, at(day, '23:30').getTime());
    await c.query(
      `INSERT INTO ${S}.consultation_sessions (id, doctor_id, local_date, start_at, end_at, capacity, expected_duration_minutes, location, created_by) VALUES ($1, $2, $3, $4, $5, 20, 9, 'Room 1', $6)`,
      [live, d.id, day, minutes(nowLocal, -70), new Date(close), boss.userId],
    );
    const crowd = free.filter((p) => p.age >= 16 && p.chronic < 0 && restedSince(p)).slice(0, 14);
    const ids: string[] = [];
    for (const [i, p] of crowd.entries()) {
      const id = await book(live, p, i % 3 ? 'PHONE' : 'WALK_IN');
      if (id) ids.push(id);
    }
    await moveSession(reception, live, 'open');
    for (const id of ids.slice(0, 11)) await checkIn(reception, id);
    const doctorUser = ctx(d.user, 'DOCTOR');
    const lines = await listServices(boss, { active: true });
    const fee = lines.filter((s) => s.on_every_visit);
    for (let n = 0; n < 7; n++) {
      await callNext(doctorUser, live);
      const id = ids[n] ?? '';
      const visit = await startVisit(doctorUser, d, id);
      const cs = pick(ADULT);
      await signVisit(
        doctorUser,
        d,
        draft.parse({
          id: visit,
          version: 1,
          complaint: cs.complaint,
          history: cs.history,
          examination: cs.exam,
          assessment: cs.assessment,
          plan: cs.plan,
          followUp: cs.follow ?? '',
          medicines: cs.meds.map((m) =>
            medicineRule.parse({
              name: m.name,
              strength: m.strength,
              form: m.form,
              dose: m.dose,
              frequency: m.frequency,
              duration: m.duration,
              quantity: m.quantity,
              instructions: m.instructions,
            }),
          ),
        }),
      );
      if (n >= 5) continue; // the last two are waiting to pay
      const p = crowd[n] as Pat;
      const med = lines.find((s) => s.code === 'MEDICINES');
      const medCents = cs.meds.reduce((a, m) => a + m.cents, 0);
      const items = [
        ...fee.map((f) => ({ serviceId: f.id, quantity: 1, unitPrice: f.price, discount: '0' })),
        ...(med && medCents ? [{ serviceId: med.id, quantity: 1, unitPrice: money(medCents), discount: '0' }] : []),
      ];
      const expected = money(items.reduce((a, i) => a + Math.round(Number(i.unitPrice) * 100), 0));
      await chargeBill(
        cashier,
        charge.parse({
          id: null,
          version: null,
          patientId: p.id,
          bookingId: id,
          items,
          expected,
          key: randomUUID(),
          method: n % 3 === 2 ? 'CARD_EXTERNAL' : 'CASH',
          reference: n % 3 === 2 ? 'SLIP 482913' : '',
        }),
      );
    }
    await callNext(doctorUser, live);
    await startVisit(doctorUser, d, ids[7] ?? '');

    // A walk-in who could not wait: a bill saved for later.
    const later = free.find((p) => restedSince(p) && !crowd.includes(p) && p.age >= 16);
    const clinicFee = fee.find((f) => f.code === 'CLINIC_FEE');
    if (later && clinicFee)
      await saveDraft(cashier, {
        id: null,
        version: null,
        patientId: later.id,
        bookingId: null,
        items: [{ serviceId: clinicFee.id, quantity: 1, unitPrice: clinicFee.price, discount: '0.00' }],
        expected: clinicFee.price,
        key: randomUUID(),
      });

    // Today's children's clinic, if it has not finished.
    const kid = docs.find((x) => x.kind === 'child');
    if (kid && (weekday(day) === 2 || weekday(day) === 4) && at(day, '18:00').getTime() > nowLocal.getTime() + 30 * 60_000) {
      const sid = randomUUID();
      const startAt = new Date(Math.max(at(day, '15:30').getTime(), nowLocal.getTime() + 5 * 60_000));
      await c.query(
        `INSERT INTO ${S}.consultation_sessions (id, doctor_id, local_date, start_at, end_at, capacity, expected_duration_minutes, location, created_by) VALUES ($1, $2, $3, $4, $5, 15, 10, 'Room 2', $6)`,
        [sid, kid.id, day, startAt, at(day, '18:00'), boss.userId],
      );
      for (const p of free.filter((x) => x.age < 14 && restedSince(x)).slice(0, 9)) await book(sid, p);
    }
  }

  // Bookings for the coming two weeks, made by reception.
  const coming = await clinicDb(boss.schema)
    .selectFrom('consultation_sessions')
    .select(['id', 'doctor_id', 'local_date', 'capacity'])
    .where('local_date', '>', day)
    .where('local_date', '<=', addDays(day, 14))
    .where('status', '=', 'SCHEDULED')
    .orderBy('local_date')
    .execute();
  let ahead = 0;
  for (const s of coming) {
    const d = docs.find((x) => x.id === s.doctor_id);
    if (!d) continue;
    const days = (Date.parse(s.local_date) - Date.parse(day)) / 86_400_000;
    const fill = Math.round(s.capacity * Math.max(0.1, 0.75 - days * 0.05) * (0.7 + rnd() * 0.5));
    const pool = free.filter((p) => doctorFor(p) === d);
    for (let i = 0; i < fill; i++) if (await book(s.id, pick(pool.length ? pool : free))) ahead++;
  }
  console.log(`  ${boss.clinicName}: ${ahead} bookings in the next two weeks`);
}

/** SAMPLE-LOGINS.md, at the top of the project. Kept out of Git, because it holds the password. */
const LOGINS = new URL('../SAMPLE-LOGINS.md', import.meta.url);
const PASSWORD_LINE = /(\*\*Password for every account below:\*\* `)[^`]*(`)/;

const STARTER = (password: string) => `# Sample logins

For the made-up sample on this computer only. This file is not saved in Git, because it holds a password.

**Password for every account below:** \`${password}\`

\`npm run seed -- --fresh\` makes the sample again with a new password and writes it here by itself.

Open http://localhost:3000 after \`npm run dev\`.

| Role | Email | Notes |
| --- | --- | --- |
| Platform admin | \`admin@drcliniq.example\` | Sign in at \`/admin/sign-in\`. Sets up two-step sign in the first time |
| Manager | \`ishara@riverside.example\` | Riverside Family Clinic, Kandy. Sets up two-step sign in the first time |
| Receptionist | \`reception@riverside.example\` | |
| Receptionist | \`reception2@riverside.example\` | |
| Cashier | \`cashier@riverside.example\` | |
| Doctor | \`doctor@riverside.example\` | Dr Ruwan Silva. His queue was running when the sample was made |
| Doctor | \`doctor2@riverside.example\` | Dr Amali Dias, children |
| Doctor | \`doctor3@riverside.example\` | Dr Mohamed Faiz, internal medicine |
| Doctor | \`doctor.pending@riverside.example\` | Dr Priya Nadarajah. Papers not checked yet, so she cannot sign |
| Manager | \`ruwini@lotus.example\` | Lotus Dispensary, Galle. Sets up two-step sign in the first time |
| Receptionist | \`reception@lotus.example\` | |
| Cashier | \`cashier@lotus.example\` | |
| Doctor | \`doctor@lotus.example\` | Dr Saman Kulathunga |
`;

/** Puts the new password in SAMPLE-LOGINS.md, so the file never goes out of date. The rest of the file is left as it is. */
function saveLogins(password: string): string {
  if (!existsSync(LOGINS)) {
    writeFileSync(LOGINS, STARTER(password));
    return 'Wrote SAMPLE-LOGINS.md with the accounts and the new password.';
  }
  const text = readFileSync(LOGINS, 'utf8');
  if (!PASSWORD_LINE.test(text)) return 'SAMPLE-LOGINS.md has no password line, so it was left as it is. Put the password above in it by hand.';
  writeFileSync(
    LOGINS,
    text.replace(PASSWORD_LINE, (_all, before: string, after: string) => `${before}${password}${after}`),
  );
  return 'Saved the new password in SAMPLE-LOGINS.md.';
}

main()
  .then((password) => {
    let saved: string;
    try {
      saved = saveLogins(password);
    } catch (error) {
      saved = `Could not update SAMPLE-LOGINS.md (${error instanceof Error ? error.message : error}). Put the password above in it by hand.`;
    }
    console.log(`
Sample data is ready. Every account below uses the password:  ${password}

Platform admin      admin@drcliniq.example            (sets up two-step sign in the first time; so do the managers)

Riverside Family Clinic, Kandy
  Manager           ishara@riverside.example
  Receptionist      reception@riverside.example
  Cashier           cashier@riverside.example
  Doctor            doctor@riverside.example           Dr Ruwan Silva, family doctor, queue running now
  Doctor            doctor2@riverside.example          Dr Amali Dias, children
  Doctor            doctor3@riverside.example          Dr Mohamed Faiz, internal medicine
  Doctor            doctor.pending@riverside.example   Dr Priya Nadarajah, papers not checked yet

Lotus Dispensary, Galle (a second, smaller clinic)
  Manager           ruwini@lotus.example
  Doctor            doctor@lotus.example
  Cashier           cashier@lotus.example

Everyone is made up. SMS is in practice mode, so nothing is sent.

${saved}`);
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    await c?.query('ROLLBACK').catch(() => {});
    process.exit(1);
  });
