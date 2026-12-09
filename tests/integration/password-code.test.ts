import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sha256 } from '@/server/auth/crypto';
import { checkCode, codeSource, emailCode } from '@/server/auth/password-code';
import { db } from '@/server/db';

const run = randomUUID().slice(0, 8);
let userId: string;
const hash = (code: string) => sha256(`${userId}:password-code:${code}`);
const put = (code: string, minutes = 10, tries = 0) =>
  db()
    .insertInto('password_codes')
    .values({ user_id: userId, code_hash: hash(code), tries, expires_at: new Date(Date.now() + minutes * 60_000) })
    .onConflict((oc) => oc.column('user_id').doUpdateSet({ code_hash: hash(code), tries, expires_at: new Date(Date.now() + minutes * 60_000) }))
    .execute();

beforeAll(async () => {
  const u = await db()
    .insertInto('users')
    .values({ name: 'Code Person', email: `code_${run}@example.com`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  userId = u.id;
});
afterAll(async () => {
  await db().deleteFrom('users').where('id', '=', userId).execute();
});

describe('a code before a password change', () => {
  it('needs no code when there is neither two-step sign in nor email, as before', async () => {
    // The test settings have no SMTP.
    expect(await codeSource(userId)).toBeNull();
    expect(await emailCode(userId, `code_${run}@example.com`, 'Code Person')).toBe('failed');
  });

  it('takes the right code once, and only once', async () => {
    await put('123456');
    expect(await checkCode(userId, 'email', '654321')).toBe(false);
    expect(await checkCode(userId, 'email', '123 456')).toBe(true);
    expect(await checkCode(userId, 'email', '123456')).toBe(false);
  });

  it('refuses an old code, and a code after five wrong tries', async () => {
    await put('111111', -1);
    expect(await checkCode(userId, 'email', '111111')).toBe(false);
    await put('222222', 10, 5);
    expect(await checkCode(userId, 'email', '222222')).toBe(false);
  });

  it('counts every try', async () => {
    await put('333333');
    for (let i = 0; i < 5; i++) await checkCode(userId, 'email', '000000');
    expect(await checkCode(userId, 'email', '333333')).toBe(false);
  });

  it('refuses anything that is not six digits', async () => {
    await put('444444');
    expect(await checkCode(userId, 'email', '44444')).toBe(false);
    expect(await checkCode(userId, 'email', 'abcdef')).toBe(false);
    expect(await checkCode(userId, 'email', '444444')).toBe(true);
  });
});
