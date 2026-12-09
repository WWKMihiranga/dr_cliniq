import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legal } from '@/config/legal';
import { totp } from '@/server/auth/crypto';
import { confirmEnrolment, enrolment, verifyMfa } from '@/server/auth/mfa';
import { hashPassword } from '@/server/auth/password';
import type { ClinicUser } from '@/server/auth/session';
import { db } from '@/server/db';
import { ADMIN_PAGE, approveRegistration, listRegistrations, rejectRegistration, setClinicStatus, UserError } from '@/server/platform/clinics';
import { accept, findInvite, invite, listStaff, setStaffActive } from '@/server/platform/staff';

const run = randomUUID().slice(0, 8);
const PASS = 'Synthetic-Pass-1!';
let adminId = '';
let owner: pg.Client;

async function request(label: string) {
  const row = await db()
    .insertInto('registrations')
    .values({
      clinic_name: `${label} ${run}`,
      owner_name: 'Test Owner',
      email: `${label.toLowerCase()}_${run}@example.com`,
      mobile: '+94771234567',
      address: '1 Test Road',
      password_hash: await hashPassword(PASS),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

async function open(label: string): Promise<ClinicUser> {
  const id = await request(label);
  await approveRegistration(id, adminId);
  const row = await db()
    .selectFrom('registrations as r')
    .innerJoin('tenants as t', 't.id', 'r.tenant_id')
    .innerJoin('memberships as m', 'm.tenant_id', 't.id')
    .select(['t.id', 't.schema_name', 't.status', 'm.user_id', 'r.password_hash'])
    .where('r.id', '=', id)
    .executeTakeFirstOrThrow();
  expect(row.status).toBe('ACTIVE');
  expect(row.password_hash).toBeNull();
  return {
    sessionId: '',
    userId: row.user_id,
    name: 'Test Owner',
    email: '',
    mfaState: 'DONE',
    role: 'MANAGER',
    tenantId: row.id,
    clinicName: label,
    schema: row.schema_name,
  };
}

beforeAll(async () => {
  process.env.APP_URL = 'http://localhost:3000';
  const u = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `admin_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  adminId = u.id;
  await db().insertInto('admins').values({ user_id: u.id }).execute();
  owner = new pg.Client({ connectionString: process.env.OWNER_DATABASE_URL });
  await owner.connect();
});
afterAll(() => owner.end());

describe('opening clinics', () => {
  it('opens several at the same moment without half-built clinics', async () => {
    const clinics = await Promise.all(['Alpha', 'Beta', 'Gamma'].map(open));
    expect(new Set(clinics.map((c) => c.schema)).size).toBe(3);
    for (const c of clinics) {
      const tables = await owner.query('SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = $1', [c.schema]);
      expect(tables.rows[0].n).toBeGreaterThan(30);
      const services = await owner.query(`SELECT count(*)::int AS n FROM "${c.schema}".billing_services`);
      expect(services.rows[0].n).toBe(7);
      const sms = await owner.query(`SELECT template_body FROM "${c.schema}".notification_templates`);
      for (const row of sms.rows) expect(row.template_body).toMatch(/^\{\{clinicName\}\}: /);
    }
  });

  it('gives one result when approved twice at once', async () => {
    const id = await request('Twice');
    await Promise.allSettled([approveRegistration(id, adminId), approveRegistration(id, adminId)]);
    const n = await db().selectFrom('tenants').select(db().fn.countAll<string>().as('n')).where('clinic_name', '=', `Twice ${run}`).executeTakeFirstOrThrow();
    expect(Number(n.n)).toBe(1);
    const t = await db().selectFrom('tenants').select('status').where('clinic_name', '=', `Twice ${run}`).executeTakeFirstOrThrow();
    expect(t.status).toBe('ACTIVE');
  });

  it('cannot approve after rejecting', async () => {
    const id = await request('Nope');
    await rejectRegistration(id, adminId, 'Not a clinic');
    await expect(approveRegistration(id, adminId)).rejects.toBeInstanceOf(UserError);
  });

  it('points out a request sent again with the same email or name', async () => {
    const first = await request('Again');
    await rejectRegistration(first, adminId, 'Sent twice');
    const again = await request('Again');
    const single = await request('Once');
    const { items: waiting } = await listRegistrations('PENDING');
    expect(Number(waiting.find((r) => r.id === again)?.repeats)).toBe(1);
    expect(Number(waiting.find((r) => r.id === single)?.repeats)).toBe(0);
  });

  it('counts every request, and pages them', async () => {
    const before = await listRegistrations('PENDING');
    await request('Paged');
    const after = await listRegistrations('PENDING');
    expect(after.total).toBe(before.total + 1);
    expect(after.items.length).toBeLessThanOrEqual(ADMIN_PAGE);
    const beyond = await listRegistrations('PENDING', Math.ceil(after.total / ADMIN_PAGE) + 1);
    expect(beyond.items).toHaveLength(0);
  });

  it('ends sessions when suspended', async () => {
    const c = await open('Pause');
    await db()
      .insertInto('sessions')
      .values({
        user_id: c.userId,
        token_hash: randomUUID(),
        context: 'clinic',
        tenant_id: c.tenantId,
        mfa_state: 'DONE',
        expires_at: new Date(Date.now() + 1e6),
      })
      .execute();
    await setClinicStatus(c.tenantId, 'SUSPENDED', adminId);
    const live = await db().selectFrom('sessions').select('id').where('tenant_id', '=', c.tenantId).where('revoked_at', 'is', null).execute();
    expect(live).toHaveLength(0);
    await setClinicStatus(c.tenantId, 'ACTIVE', adminId);
  });
});

describe('staff', () => {
  it('lets an invite be used once, and only by the clinic that sent it', async () => {
    const a = await open('Stafa');
    const b = await open('Stafb');
    const link = await invite(a, { email: `desk_${run}@example.com`, role: 'RECEPTIONIST' });
    const token = link.split('/').pop()!;
    const results = await Promise.allSettled([accept({ token, name: 'Desk Person', password: PASS }), accept({ token, name: 'Desk Person', password: PASS })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const joined = await db()
      .selectFrom('users')
      .select(['terms_version', 'terms_accepted_at'])
      .where('name', '=', 'Desk Person')
      .orderBy('created_at', 'desc')
      .executeTakeFirst();
    expect(joined?.terms_version).toBe(legal.version);
    expect(joined?.terms_accepted_at).toBeInstanceOf(Date);
    expect(await findInvite(token)).toBeUndefined();
    const person = (await listStaff(a.tenantId)).find((s) => s.role === 'RECEPTIONIST')!;
    expect(await listStaff(b.tenantId)).toHaveLength(1);
    await expect(setStaffActive(b, person.id, false)).rejects.toBeInstanceOf(UserError);
    await setStaffActive(a, person.id, false);
    const own = (await listStaff(a.tenantId)).find((s) => s.user_id === a.userId)!;
    await expect(setStaffActive(a, own.id, false)).rejects.toBeInstanceOf(UserError);
  });

  it('never replaces the password of an existing account', async () => {
    const a = await open('Keep');
    const link = await invite(a, { email: `late_${run}@example.com`, role: 'CASHIER' });
    await db()
      .insertInto('users')
      .values({ name: 'Earlier', email: `late_${run}@example.com`, password_hash: 'original' })
      .execute();
    await expect(accept({ token: link.split('/').pop()!, name: 'Intruder', password: PASS })).rejects.toBeInstanceOf(UserError);
    const u = await db().selectFrom('users').select('password_hash').where('email', '=', `late_${run}@example.com`).executeTakeFirstOrThrow();
    expect(u.password_hash).toBe('original');
  });
});

describe('two-step sign in', () => {
  it('accepts a code once and each recovery code once', async () => {
    const { secret, qr } = await enrolment(adminId, 'a@example.com');
    expect(qr).toContain('<svg');
    const step = Math.floor(Date.now() / 30_000);
    expect(await confirmEnrolment(adminId, '000000')).toBeNull();
    const codes = await confirmEnrolment(adminId, totp(secret, step));
    expect(codes).toHaveLength(8);
    expect(await verifyMfa(adminId, totp(secret, step))).toBe(false);
    expect(await verifyMfa(adminId, totp(secret, step + 1))).toBe(true);
    expect(await verifyMfa(adminId, codes![0]!)).toBe(true);
    expect(await verifyMfa(adminId, codes![0]!)).toBe(false);
  });
});

describe('database permissions', () => {
  it('keeps the app role away from structure and audit history', async () => {
    const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await app.connect();
    for (const sql of ['CREATE SCHEMA sneaky', 'DELETE FROM platform.audit_log', "UPDATE platform.audit_log SET action = 'x'", 'DROP TABLE platform.users']) {
      await expect(app.query(sql)).rejects.toThrow(/permission denied|must be owner/);
    }
    await app.end();
  });
});
