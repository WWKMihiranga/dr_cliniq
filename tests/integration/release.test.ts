import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { unzipSync } from 'fflate';
import { sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { patient as patientRule } from '@/lib/clinic-validation';
import { sha256 } from '@/server/auth/crypto';
import { checkPass, confirmPassword, givePass } from '@/server/auth/pass';
import { hashPassword, verifyPassword } from '@/server/auth/password';
import {
  choosePassword,
  clinicDoctors,
  doctorLink,
  doctorTwoStepOff,
  emailLink,
  findReset,
  managerLink,
  managerTwoStepOff,
  staffLink,
  staffTwoStepOff,
} from '@/server/auth/reset';
import type { AdminUser, ClinicUser } from '@/server/auth/session';
import { askForBackup, lastGood, listBackups, pathOf, readyBackup, removeBackup } from '@/server/backup/backups';
import { EXPORT, exportClinic, LEFT_OUT } from '@/server/backup/export';
import { makeBackup, readBack } from '@/server/backup/make';
import { restoreAll, restoreClinic } from '@/server/backup/restore';
import { backupDue, planDaily, tidyBackups } from '@/server/backup/run';
import { lock, unlock } from '@/server/backup/vault';
import { createPatient } from '@/server/clinic/patients';
import { clinicDb, db } from '@/server/db';
import { mailReady, sendMail } from '@/server/mail';
import { approveRegistration, setClinicStatus } from '@/server/platform/clinics';

const run = randomUUID().slice(0, 8);
const dir = mkdtempSync(join(tmpdir(), 'nq-backup-'));
const owner = process.env.OWNER_DATABASE_URL ?? '';
let admin: AdminUser;
let a: ClinicUser;
let b: ClinicUser;
const made: string[] = [];

async function clinic(label: string): Promise<ClinicUser> {
  const reg = await db()
    .insertInto('registrations')
    .values({
      clinic_name: `${label} ${run}`,
      owner_name: 'Owner',
      email: `${label.toLowerCase()}_${run}@example.com`,
      mobile: '+94771234567',
      address: 'x road',
      password_hash: await hashPassword('Old-Password-1!'),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await approveRegistration(reg.id, admin.userId);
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
const pat = (u: ClinicUser, fullName: string) =>
  createPatient(u, patientRule.parse({ fullName, phone: `077${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}` }), randomUUID());
const people = async (u: ClinicUser) =>
  (await clinicDb(u.schema).selectFrom('patients').select('full_name').orderBy('full_name').execute()).map((p) => p.full_name);
async function staff(u: ClinicUser, role: 'CASHIER' | 'MANAGER' | 'DOCTOR' = 'CASHIER') {
  const user = await db()
    .insertInto('users')
    .values({ name: 'Staff', email: `s_${randomUUID()}@example.com`, password_hash: await hashPassword('Old-Password-1!') })
    .returning('id')
    .executeTakeFirstOrThrow();
  const m = await db().insertInto('memberships').values({ tenant_id: u.tenantId, user_id: user.id, role }).returning('id').executeTakeFirstOrThrow();
  return { user: user.id, membership: m.id };
}
const boss = async (text: string, database = 'postgres') => {
  const u = new URL(owner);
  u.username = 'postgres';
  u.password = process.env.DB_SUPERUSER_PASSWORD ?? '';
  u.pathname = `/${database}`;
  const c = new pg.Client({ connectionString: u.href });
  await c.connect();
  try {
    return await c.query(text);
  } finally {
    await c.end();
  }
};
const scratch = async () => {
  const name = `restore_test_${randomBytes(4).toString('hex')}`;
  await boss(`CREATE DATABASE ${name} OWNER clinic_owner`);
  made.push(name);
  const u = new URL(owner);
  u.pathname = `/${name}`;
  return u.href;
};
const read = async (s: Readable) => {
  const parts: Buffer[] = [];
  for await (const p of s) parts.push(p);
  return Buffer.concat(parts);
};

beforeAll(async () => {
  process.env.BACKUP_DIR = dir;
  process.env.APP_URL = 'http://localhost:3000';
  // Earlier runs leave hundreds of made-up clinics; a backup of them all is slow and proves nothing more.
  const u = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `r_${run}@example.com`, password_hash: await hashPassword('Old-Password-1!') })
    .returning('id')
    .executeTakeFirstOrThrow();
  admin = { sessionId: '', userId: u.id, name: 'Admin', email: '', mfaState: 'DONE' };
  [a, b] = [await clinic('Ra'), await clinic('Rb')];
  await db().deleteFrom('backups').execute();
});
afterAll(async () => {
  for (const name of made) await boss(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  rmSync(dir, { recursive: true, force: true });
});

describe('the locked file', () => {
  it('opens to exactly what went in, whatever the size', async () => {
    for (const n of [0, 1, 70_000, 3_000_000]) {
      const data = randomBytes(n);
      const path = join(dir, `x${n}.nqb`);
      await lock(Readable.from(n ? [data.subarray(0, n >> 1), data.subarray(n >> 1)] : []), path);
      expect((await read(await unlock(path))).equals(data)).toBe(true);
      expect(readFileSync(path).includes(data.subarray(0, 32)) && n > 32).toBe(false);
    }
  });
  it('refuses a changed, cut, lengthened or foreign file, and another key', async () => {
    const path = join(dir, 'y.nqb');
    await lock(Readable.from([randomBytes(5000)]), path);
    const good = readFileSync(path);
    const bad = async (bytes: Buffer) => {
      const p = join(dir, 'z.nqb');
      writeFileSync(p, bytes);
      await expect((async () => read(await unlock(p)))()).rejects.toThrow();
    };
    for (const at of [4, 20, 2500, good.length - 1]) {
      const copy = Buffer.from(good);
      copy[at] = (copy[at] ?? 0) ^ 1;
      await bad(copy);
    }
    await bad(good.subarray(0, good.length - 1));
    await bad(Buffer.concat([good, Buffer.from('x')]));
    await bad(Buffer.from('hello'));
    await bad(randomBytes(100));
    await expect(unlock(join(dir, 'z.nqb'))).rejects.toThrow('not a backup file');
    const key = process.env.BACKUP_KEY;
    process.env.BACKUP_KEY = 'ab'.repeat(32);
    await bad(good);
    process.env.BACKUP_KEY = 'short';
    await expect(unlock(path)).rejects.toThrow('BACKUP_KEY');
    process.env.BACKUP_KEY = key;
  });
  it('leaves nothing behind when the source breaks', async () => {
    const path = join(dir, 'broken.nqb');
    const source = Readable.from(
      (async function* () {
        yield randomBytes(1000);
        throw new Error('lost connection');
      })(),
    );
    await expect(lock(source, path)).rejects.toThrow('lost connection');
    expect(readdirSync(dir).filter((f) => f.startsWith('broken'))).toEqual([]);
  });
});

describe('backups', () => {
  it('are made on request, read back, listed, and only one at a time', async () => {
    const id = await askForBackup(admin.userId, 'Before the update');
    await expect(askForBackup(admin.userId, null)).rejects.toThrow('already being made');
    const both = await Promise.all([backupDue(), backupDue()]);
    expect(both.sort()).toEqual(['made', 'none']);
    const row = (await listBackups()).find((x) => x.id === id);
    expect(row).toMatchObject({ status: 'READY', there: true, note: 'Before the update', by: 'Admin', attempts: 1 });
    expect(Number(row?.rows_count)).toBeGreaterThan(50);
    expect(row?.clinics).toBeGreaterThanOrEqual(2);
    const path = (await readyBackup(id))?.path ?? '';
    const inside = await readBack(owner, path);
    expect(inside.tables.has(`${a.schema}.patients`)).toBe(true);
    expect(inside.tables.has('platform.users')).toBe(true);
    expect(await lastGood()).not.toBeNull();
    const raw = readFileSync(path);
    expect(raw.includes('platform')).toBe(false);
    await expect(removeBackup(admin.userId, id)).rejects.toThrow('newest good backup');
    appendFileSync(path, 'x');
    expect((await listBackups()).find((x) => x.id === id)?.there).toBe(false);
  }, 120_000);

  it('try again when they fail, then say so, and never keep a half-made file', async () => {
    const id = await askForBackup(admin.userId, null);
    const keep = process.env.OWNER_DATABASE_URL;
    const u = new URL(owner);
    u.pathname = '/no_such_database';
    process.env.OWNER_DATABASE_URL = u.href;
    for (let n = 1; n <= 3; n++) {
      expect(await backupDue()).toBe('failed');
      const row = (await listBackups()).find((x) => x.id === id);
      expect(row?.status).toBe(n < 3 ? 'WAITING' : 'FAILED');
      expect(row?.problem).toContain('no_such_database');
      await db()
        .updateTable('backups')
        .set({ next_attempt_at: new Date(0) })
        .where('id', '=', id)
        .execute();
    }
    process.env.OWNER_DATABASE_URL = keep;
    expect(readdirSync(dir).filter((f) => f.endsWith('.part'))).toEqual([]);
    expect(await backupDue()).toBe('none');
    await removeBackup(admin.userId, id);
  }, 60_000);

  it('pick up after a worker that stopped half way', async () => {
    const id = await askForBackup(admin.userId, null);
    await db()
      .updateTable('backups')
      .set({ status: 'RUNNING', attempts: 1, started_at: new Date(Date.now() - 4 * 3_600_000) })
      .where('id', '=', id)
      .execute();
    expect(await backupDue()).toBe('made');
  }, 120_000);

  it('are planned once a night, and old nightly ones go while manual ones stay', async () => {
    await planDaily(new Date('2026-01-01T19:00:00Z')); // half past midnight in Sri Lanka
    expect((await listBackups()).some((x) => x.kind === 'DAILY')).toBe(false);
    await planDaily(new Date('2026-01-01T22:00:00Z'));
    await planDaily(new Date('2026-01-01T23:00:00Z'));
    const daily = (await listBackups()).filter((x) => x.kind === 'DAILY');
    expect(daily).toHaveLength(1);
    await db().deleteFrom('backups').execute();
    const old = new Date(Date.now() - 90 * 86_400_000);
    for (let n = 0; n < 8; n++) {
      const file = `old-${n}.nqb`;
      writeFileSync(pathOf(file), 'x');
      await db()
        .insertInto('backups')
        .values({
          kind: n === 7 ? 'MANUAL' : 'DAILY',
          day: n === 7 ? null : `2026-01-0${n + 1}`,
          status: 'READY',
          file_name: file,
          size_bytes: 1,
          sha256: 'x',
          finished_at: new Date(old.getTime() - n * 86_400_000),
        })
        .execute();
    }
    await tidyBackups();
    // The newest five stay whatever their age; the manual one stays too.
    expect((await listBackups()).map((x) => x.file_name).sort()).toEqual(['old-0.nqb', 'old-1.nqb', 'old-2.nqb', 'old-3.nqb', 'old-4.nqb', 'old-7.nqb']);
    expect(readdirSync(dir)).not.toContain('old-5.nqb');
  });

  it('cannot be pointed at another file', () => {
    for (const bad of ['../.env', '/etc/passwd', 'a/b.nqb', 'x.txt']) expect(() => pathOf(bad)).toThrow();
  });
});

describe('putting data back', () => {
  it('restores everything exactly into an empty database, with old sign-ins ended and nothing sent again', async () => {
    await pat(a, 'Before Backup');
    await db()
      .insertInto('sessions')
      .values({
        user_id: a.userId,
        token_hash: sha256(randomUUID()),
        context: 'clinic',
        tenant_id: a.tenantId,
        mfa_state: 'DONE',
        expires_at: new Date(Date.now() + 1e7),
      })
      .execute();
    await db().insertInto('sms_jobs').values({ tenant_id: a.tenantId, outbox_id: randomUUID() }).execute();
    await sql`UPDATE platform.sms_gateway SET mode = 'LIVE'`.execute(db());
    const path = join(dir, 'all.nqb');
    await makeBackup(owner, path);
    await sql`UPDATE platform.sms_gateway SET mode = 'PRACTICE'`.execute(db());
    const url = await scratch();
    const inside = await restoreAll(url, path);
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    const count = async (t: string, where = '') => Number((await c.query(`SELECT count(*) AS n FROM ${t} ${where}`)).rows[0].n);
    for (const [t, n] of inside.tables) {
      const [s, name] = t.split('.');
      expect(await count(`"${s}"."${name}"`), t).toBe(n + (t === 'platform.audit_log' ? 1 : 0));
    }
    expect(await count('platform.sessions', 'WHERE revoked_at IS NULL')).toBe(0);
    expect(await count('platform.sms_jobs', `WHERE status = 'PENDING'`)).toBe(0);
    expect((await c.query('SELECT mode FROM platform.sms_gateway')).rows[0].mode).toBe('OFF');
    // The safety rules come back too, and the everyday account still cannot change payments.
    expect(
      (await c.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'payment_fits' AND tgrelid = '"${a.schema}".payments'::regclass`)).rows[0].n,
    ).toBe(1);
    expect(
      (
        await c.query(
          `SELECT has_table_privilege('clinic_app', '"${a.schema}".payments', 'DELETE') AS x, has_table_privilege('clinic_app', '"${a.schema}".payments', 'INSERT') AS y`,
        )
      ).rows[0],
    ).toEqual({ x: false, y: true });
    await c.end();
    await expect(restoreAll(url, path)).rejects.toThrow('not empty');
    await db().deleteFrom('sms_jobs').where('tenant_id', '=', a.tenantId).execute();
  }, 240_000);

  it('never touches the database when the file is damaged', async () => {
    const path = join(dir, 'damaged.nqb');
    await makeBackup(owner, path);
    const bytes = readFileSync(path);
    bytes[bytes.length >> 1] = (bytes[bytes.length >> 1] ?? 0) ^ 1;
    writeFileSync(path, bytes);
    const url = await scratch();
    await expect(restoreAll(url, path)).rejects.toThrow();
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    expect((await c.query(`SELECT count(*)::int AS n FROM pg_namespace WHERE nspname = 'platform'`)).rows[0].n).toBe(0);
    await c.end();
  }, 120_000);

  it('puts one suspended clinic back, keeps its newer data beside it, and leaves others alone', async () => {
    const path = join(dir, 'one.nqb');
    await pat(b, 'Other Clinic Person');
    await makeBackup(owner, path);
    await pat(a, 'Added Later');
    await pat(b, 'Other Added Later');
    await expect(restoreClinic(owner, path, a.schema)).rejects.toThrow('Suspend');
    await setClinicStatus(a.tenantId, 'SUSPENDED', admin.userId);
    const { kept } = await restoreClinic(owner, path, a.schema);
    expect(await people(a)).toEqual(['Before Backup']);
    expect(await people(b)).toEqual(['Other Added Later', 'Other Clinic Person']);
    const c = new pg.Client({ connectionString: owner });
    await c.connect();
    expect((await c.query(`SELECT count(*)::int AS n FROM "${kept}".patients`)).rows[0].n).toBe(2);
    await c.query(`DROP SCHEMA "${kept}" CASCADE`);
    await c.end();
    await setClinicStatus(a.tenantId, 'ACTIVE', admin.userId);
    await pat(a, 'Works Again');
    expect(await people(a)).toEqual(['Before Backup', 'Works Again']);
    await expect(restoreClinic(owner, path, 'clinic_nobody_000000')).rejects.toThrow('not in this backup');
    await expect(restoreClinic(owner, path, 'public; DROP SCHEMA x')).rejects.toThrow();
  }, 240_000);
});

describe('the manager’s own copy', () => {
  it('holds every table of this clinic and nothing of others, and cannot run formulas', async () => {
    await pat(a, '=HYPERLINK("http://x")');
    const bytes = new Uint8Array(await new Response(exportClinic(a)).arrayBuffer());
    const zip = unzipSync(bytes);
    const names = Object.keys(zip);
    expect(names).toEqual(expect.arrayContaining(['read-me.txt', 'staff.csv', ...EXPORT.map(([, n]) => `${n}.csv`)]));
    const text = (n: string) => new TextDecoder().decode(zip[n]);
    expect(text('patients.csv')).toContain('Before Backup');
    expect(text('patients.csv')).toContain(`"'=HYPERLINK(`);
    expect(text('patient-phones.csv')).toContain('Before Backup');
    const all = names.map(text).join('\n');
    expect(all).not.toContain('Other Clinic Person');
    expect(all).not.toContain('password');
    expect(all).not.toContain('token_hash');
  });
  it('lists every table, so a new one is never forgotten', async () => {
    const c = new pg.Client({ connectionString: owner });
    await c.connect();
    const { rows } = await c.query('SELECT table_name FROM information_schema.tables WHERE table_schema = $1', [a.schema]);
    await c.end();
    expect(rows.map((r) => r.table_name).sort()).toEqual([...EXPORT.map(([t]) => t), ...LEFT_OUT].sort());
  });
  it('is only for managers', () => {
    for (const role of ['DOCTOR', 'CASHIER', 'RECEPTIONIST'] as const) expect(() => exportClinic({ ...a, role })).toThrow('Only a manager');
  });
  it('copes with thousands of rows and a person who stops half way', async () => {
    const big = await clinic('Rc');
    await clinicDb(big.schema)
      .insertInto('patients')
      .columns(['id', 'patient_number', 'full_name', 'created_by'])
      .expression(sql`SELECT gen_random_uuid(), 'BIG-' || n, 'Person ' || n, gen_random_uuid() FROM generate_series(1, 5300) n` as never)
      .execute();
    const zip = unzipSync(new Uint8Array(await new Response(exportClinic(big)).arrayBuffer()));
    expect(new TextDecoder().decode(zip['patients.csv']).trim().split('\r\n')).toHaveLength(5301);
    const reader = exportClinic(big).getReader();
    await reader.read();
    await reader.cancel();
    await pat(big, 'Still works');
  }, 60_000);
});

describe('confirming it is really you', () => {
  it('gives a pass for one person, one thing and a short time', () => {
    const pass = givePass('u1', 't1');
    expect(checkPass(pass, 'u1', 't1')).toBe(true);
    expect(checkPass(pass, 'u2', 't1')).toBe(false);
    expect(checkPass(pass, 'u1', 't2')).toBe(false);
    for (const bad of [null, '', 'x.y.z', `${pass}x`]) expect(checkPass(bad, 'u1', 't1')).toBe(false);
    const real = Date.now;
    Date.now = () => real() + 6 * 60_000;
    expect(checkPass(pass, 'u1', 't1')).toBe(false);
    Date.now = real;
  });
  it('stops guessing after five tries', async () => {
    const s = await staff(a);
    expect(await confirmPassword(s.user, 'Old-Password-1!')).toBe('ok');
    for (let n = 0; n < 5; n++) expect(await confirmPassword(s.user, 'nope')).toBe('wrong');
    expect(await confirmPassword(s.user, 'Old-Password-1!')).toBe('wait');
  });
});

describe('new passwords', () => {
  const token = (link: string) => link.split('/').at(-1) ?? '';
  it('work once, end every sign-in, and replace earlier links', async () => {
    const s = await staff(a);
    await db()
      .insertInto('sessions')
      .values({
        user_id: s.user,
        token_hash: sha256(randomUUID()),
        context: 'clinic',
        tenant_id: a.tenantId,
        mfa_state: 'DONE',
        expires_at: new Date(Date.now() + 1e7),
      })
      .execute();
    const first = token(await staffLink(a, s.membership));
    const second = token(await staffLink(a, s.membership));
    expect(await findReset(first)).toBeUndefined();
    expect((await findReset(second))?.id).toBe(s.user);
    const tries = await Promise.allSettled([1, 2, 3].map(() => choosePassword(second, 'New-Password-2!')));
    expect(tries.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const u = await db().selectFrom('users').select('password_hash').where('id', '=', s.user).executeTakeFirstOrThrow();
    expect(await verifyPassword(u.password_hash, 'New-Password-2!')).toBe(true);
    expect(await db().selectFrom('sessions').select('id').where('user_id', '=', s.user).where('revoked_at', 'is', null).execute()).toEqual([]);
    const third = token(await staffLink(a, s.membership));
    await db()
      .updateTable('password_resets')
      .set({ expires_at: new Date(0) })
      .where('token_hash', '=', sha256(third))
      .execute();
    await expect(choosePassword(third, 'New-Password-3!')).rejects.toThrow('ended');
  });
  it('are given by managers only to their own staff, never to other managers or clinics', async () => {
    const other = await staff(b);
    const peer = await staff(a, 'MANAGER');
    for (const m of [other.membership, peer.membership, randomUUID()]) {
      await expect(staffLink(a, m)).rejects.toThrow('cannot be changed');
      await expect(staffTwoStepOff(a, m)).rejects.toThrow('cannot be changed');
    }
    expect(token(await managerLink(admin, b.tenantId)).length).toBeGreaterThan(30);
  });
  it('are never given to a doctor by the manager, only by the platform, so nobody else can sign in their name', async () => {
    const d = await staff(a, 'DOCTOR');
    await db().insertInto('user_mfa').values({ user_id: d.user, secret_sealed: 'x', confirmed_at: new Date() }).execute();
    await expect(staffLink(a, d.membership)).rejects.toThrow('cannot be changed');
    await expect(staffTwoStepOff(a, d.membership)).rejects.toThrow('cannot be changed');
    expect((await clinicDoctors(a.tenantId)).find((x) => x.id === d.membership)?.two_step).toBe(true);
    expect((await findReset(token(await doctorLink(admin, d.membership))))?.id).toBe(d.user);
    await doctorTwoStepOff(admin, d.membership);
    expect(await db().selectFrom('user_mfa').select('user_id').where('user_id', '=', d.user).execute()).toEqual([]);
    const desk = await staff(a);
    for (const m of [desk.membership, randomUUID()]) {
      await expect(doctorLink(admin, m)).rejects.toThrow('cannot be changed');
      await expect(doctorTwoStepOff(admin, m)).rejects.toThrow('cannot be changed');
    }
  });
  it('can also end two-step sign in for someone who lost their phone', async () => {
    const s = await staff(a);
    for (const id of [s.user, b.userId]) await db().insertInto('user_mfa').values({ user_id: id, secret_sealed: 'x', confirmed_at: new Date() }).execute();
    await staffTwoStepOff(a, s.membership);
    await managerTwoStepOff(admin, b.tenantId);
    expect(await db().selectFrom('user_mfa').select('user_id').where('user_id', 'in', [s.user, b.userId]).execute()).toEqual([]);
  });
});

describe('email', () => {
  it('sends the link in plain text through any SMTP server, and is simply off without one', async () => {
    expect(mailReady()).toBe(false);
    expect(await sendMail('x@example.com', 'Hi', 'text')).toBe(false);
    let got = '';
    const server = createServer((socket) => {
      let data = false;
      socket.write('220 ready\r\n');
      socket.on('data', (d) => {
        const t = d.toString();
        got += t;
        if (data) {
          if (t.endsWith('\r\n.\r\n')) {
            data = false;
            socket.write('250 kept\r\n');
          }
          return;
        }
        for (const l of t.split('\r\n').filter(Boolean)) {
          if (l.startsWith('DATA')) {
            data = true;
            socket.write('354 go\r\n');
          } else if (l.startsWith('QUIT')) socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    process.env.SMTP_URL = `smtp://127.0.0.1:${(server.address() as { port: number }).port}`;
    process.env.MAIL_FROM = 'no-reply@example.com';
    const u = await db()
      .insertInto('users')
      .values({ name: 'Mail Person', email: `mail_${run}@example.com`, password_hash: 'x' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await emailLink(`mail_${run}@example.com`);
    await emailLink(`nobody_${run}@example.com`);
    const link = /http:\/\/localhost:3000\/reset\/([\w-]+)/.exec(got.replace(/=\r\n/g, ''))?.[1] ?? '';
    expect((await findReset(link))?.id).toBe(u.id);
    expect(got).not.toContain('nobody_');
    server.close();
    delete process.env.SMTP_URL;
    delete process.env.MAIL_FROM;
  });
});

it('keeps the tool itself honest', () => {
  expect(execFileSync('node', ['scripts/check-brand.mts']).toString()).toContain('No retired');
});
