import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// One browser's cookies, and a fresh request for every step, as the real server gives.
const jar = new Map<string, string>();
const clears: (() => void)[] = [];
const newRequest = () => {
  for (const clear of clears) clear();
};
class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (o: { name: string }) => jar.delete(o.name),
  }),
  headers: async () => new Headers(),
}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => fn() }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
    const kept = new Map<string, R>();
    clears.push(() => kept.clear());
    return (...args: A) => {
      const key = JSON.stringify(args);
      if (!kept.has(key)) kept.set(key, fn(...args));
      return kept.get(key) as R;
    };
  },
}));

const { clinicSignIn, enrolClinic } = await import('@/app/auth-actions');
const { turnOffTwoStep } = await import('@/app/clinic/actions');
const { totp } = await import('@/server/auth/crypto');
const { enrolment } = await import('@/server/auth/mfa');
const { hashPassword } = await import('@/server/auth/password');
const { IDLE_MINUTES, pendingClinicUser, requireAdmin, requireClinic, startSession } = await import('@/server/auth/session');
const { db } = await import('@/server/db');
const { approveRegistration } = await import('@/server/platform/clinics');

const run = randomUUID().slice(0, 8);
const PASS = 'Synthetic-Pass-1!';
let tenantId = '';
let managerEmail = '';
let managerId = '';

const caught = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (error) {
    if (error instanceof Redirect) return error.to;
    throw error;
  }
  return null;
};
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const current = () => db().selectFrom('sessions').selectAll().where('user_id', '=', managerId).orderBy('created_at', 'desc').executeTakeFirstOrThrow();
const quietFor = (sessionId: string, minutes: number) =>
  db()
    .updateTable('sessions')
    .set({ last_seen_at: new Date(Date.now() - minutes * 60_000) })
    .where('id', '=', sessionId)
    .execute();
async function person(role: 'RECEPTIONIST' | 'MANAGER') {
  const email = `p_${randomUUID().slice(0, 8)}@example.com`;
  const u = await db()
    .insertInto('users')
    .values({ name: 'Person', email, password_hash: await hashPassword(PASS) })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db().insertInto('memberships').values({ tenant_id: tenantId, user_id: u.id, role }).execute();
  return { email, id: u.id };
}

beforeAll(async () => {
  process.env.APP_URL = 'http://localhost:3000';
  const admin = await db()
    .insertInto('users')
    .values({ name: 'Admin', email: `adm_${run}@example.com`, password_hash: await hashPassword(PASS) })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db().insertInto('admins').values({ user_id: admin.id }).execute();
  managerEmail = `mgr_${run}@example.com`;
  const reg = await db()
    .insertInto('registrations')
    .values({
      clinic_name: `Signin ${run}`,
      owner_name: 'Owner',
      email: managerEmail,
      mobile: '+94771234567',
      address: 'x road',
      password_hash: await hashPassword(PASS),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await approveRegistration(reg.id, admin.id);
  const t = await db()
    .selectFrom('registrations as r')
    .innerJoin('memberships as m', 'm.tenant_id', 'r.tenant_id')
    .select(['m.tenant_id', 'm.user_id'])
    .where('r.id', '=', reg.id)
    .executeTakeFirstOrThrow();
  tenantId = t.tenant_id as string;
  managerId = t.user_id;
});
beforeEach(() => {
  jar.clear();
  newRequest();
});

describe('signing in', () => {
  it('makes a manager set up two-step sign in first, and keep it on', async () => {
    expect(await caught(clinicSignIn({}, form({ email: managerEmail, password: PASS })))).toBe('/verify');
    newRequest();
    expect((await current()).mfa_state).toBe('ENROLL');
    expect(await caught(requireClinic())).toBe('/verify');
    newRequest();
    const { secret } = await enrolment(managerId, managerEmail);
    const done = await enrolClinic({}, form({ code: totp(secret, Math.floor(Date.now() / 30_000)) }));
    expect(done.codes).toHaveLength(8);
    newRequest();
    expect((await requireClinic()).role).toBe('MANAGER');
    newRequest();
    expect(await turnOffTwoStep({}, form({ password: PASS, code: '000000' }))).toEqual({ message: 'Managers must keep two-step sign in on.' });
  });
  it('lets other staff in without it', async () => {
    const desk = await person('RECEPTIONIST');
    expect(await caught(clinicSignIn({}, form({ email: desk.email, password: PASS })))).toBe('/clinic');
    newRequest();
    expect((await requireClinic()).role).toBe('RECEPTIONIST');
  });
});

describe('idle sign-out', () => {
  it('ends a clinic sign-in after 30 quiet minutes, and says why', async () => {
    expect(IDLE_MINUTES).toEqual({ admin: 15, clinic: 30 });
    const desk = await person('RECEPTIONIST');
    await startSession({ userId: desk.id, context: 'clinic', tenantId, mfaState: 'DONE' });
    const s = await db().selectFrom('sessions').select('id').where('user_id', '=', desk.id).executeTakeFirstOrThrow();

    await quietFor(s.id, 29);
    newRequest();
    expect(await pendingClinicUser()).not.toBeNull();
    const touched = await db().selectFrom('sessions').select('last_seen_at').where('id', '=', s.id).executeTakeFirstOrThrow();
    expect(Date.now() - touched.last_seen_at.getTime()).toBeLessThan(10_000);

    await quietFor(s.id, 31);
    newRequest();
    expect(await caught(requireClinic())).toBe('/sign-in?idle=1');
    const ended = await db().selectFrom('sessions').select('revoked_at').where('id', '=', s.id).executeTakeFirstOrThrow();
    expect(ended.revoked_at).not.toBeNull();
    // Coming back later is a plain sign-in page.
    newRequest();
    expect(await caught(requireClinic())).toBe('/sign-in');
  });
  it('ends a platform sign-in after 15 quiet minutes', async () => {
    const admin = await db().selectFrom('users').select('id').where('email', '=', `adm_${run}@example.com`).executeTakeFirstOrThrow();
    await startSession({ userId: admin.id, context: 'admin', mfaState: 'DONE' });
    const s = await db().selectFrom('sessions').select('id').where('user_id', '=', admin.id).orderBy('created_at', 'desc').executeTakeFirstOrThrow();
    newRequest();
    expect((await requireAdmin()).userId).toBe(admin.id);
    await quietFor(s.id, 16);
    newRequest();
    expect(await caught(requireAdmin())).toBe('/admin/sign-in?idle=1');
  });
});
