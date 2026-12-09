import 'server-only';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { db } from '../db';
import { mailReady, sendMail } from '../mail';
import { sha256 } from './crypto';
import { mfaEnabled, verifyMfa } from './mfa';
import { allow } from './rate-limit';

const MINUTES = 10;
const TRIES = 5;

/** Where the code comes from: the authenticator app when two-step is on, otherwise email. Null when neither can be used. */
export async function codeSource(userId: string): Promise<'app' | 'email' | null> {
  if (await mfaEnabled(userId)) return 'app';
  return mailReady() ? 'email' : null;
}

const hash = (userId: string, code: string) => sha256(`${userId}:password-code:${code}`);

/** A new code ends the earlier one. Returns false when too many were asked for, or the email could not be sent. */
export async function emailCode(userId: string, email: string, name: string): Promise<'sent' | 'wait' | 'failed'> {
  if (!(await allow('password-code', userId, 5, 3600))) return 'wait';
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const values = { code_hash: hash(userId, code), tries: 0, expires_at: new Date(Date.now() + MINUTES * 60_000) };
  await db()
    .insertInto('password_codes')
    .values({ user_id: userId, ...values })
    .onConflict((oc) => oc.column('user_id').doUpdateSet(values))
    .execute();
  const sent = await sendMail(
    email,
    'Your code to change your password',
    `Hello ${name},\n\nYour code is ${code}. It works once, for ${MINUTES} minutes.\n\nIf you did not try to change your password, sign in and change it now, or tell your manager.`,
  );
  return sent ? 'sent' : 'failed';
}

/** A wrong code counts against the code; after five, a new one is needed. A right one is used up. */
export async function checkCode(userId: string, source: 'app' | 'email', input: string): Promise<boolean> {
  const code = input.replace(/\s/g, '');
  if (source === 'app') return verifyMfa(userId, code);
  if (!/^\d{6}$/.test(code)) return false;
  const row = await db()
    .updateTable('password_codes')
    .set((eb) => ({ tries: eb('tries', '+', 1) }))
    .where('user_id', '=', userId)
    .where('expires_at', '>', new Date())
    .where('tries', '<', TRIES)
    .returning('code_hash')
    .executeTakeFirst();
  if (!row) return false;
  const right = timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hash(userId, code)));
  if (right) await db().deleteFrom('password_codes').where('user_id', '=', userId).execute();
  return right;
}
