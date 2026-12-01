import 'server-only';
import { db } from '../db';
import { open, seal } from './crypto';
import { verifyPassword } from './password';
import { allow, clearLimit } from './rate-limit';

/** Asks for the password again before something that cannot be taken back, such as a download of everything. */
export async function confirmPassword(userId: string, password: string): Promise<'ok' | 'wrong' | 'wait'> {
  if (!(await allow('confirm', userId, 5, 900))) return 'wait';
  const row = await db().selectFrom('users').select('password_hash').where('id', '=', userId).executeTakeFirst();
  if (!(await verifyPassword(row?.password_hash, password))) return 'wrong';
  await clearLimit('confirm', userId);
  return 'ok';
}

const MINUTES = 5;
/** A short pass for one person and one thing, so the link is useless to anyone else. */
export const givePass = (userId: string, thing: string) => seal(JSON.stringify([userId, thing, Date.now() + MINUTES * 60_000]));
export function checkPass(pass: string | null, userId: string, thing: string): boolean {
  try {
    const [who, what, until] = JSON.parse(open(pass ?? ''));
    return who === userId && what === thing && Number(until) > Date.now();
  } catch {
    return false;
  }
}
