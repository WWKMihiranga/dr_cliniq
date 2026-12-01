import 'server-only';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { brand } from '@/config/brand';
import { db } from '../db';
import { matchTotp, newTotpSecret, open, seal, sha256 } from './crypto';

export async function mfaEnabled(userId: string): Promise<boolean> {
  const row = await db().selectFrom('user_mfa').select('user_id').where('user_id', '=', userId).where('confirmed_at', 'is not', null).executeTakeFirst();
  return Boolean(row);
}

/** Reuses an unconfirmed secret so reloading the page keeps the same QR code. */
export async function enrolment(userId: string, email: string) {
  await db()
    .insertInto('user_mfa')
    .values({ user_id: userId, secret_sealed: seal(newTotpSecret()) })
    .onConflict((oc) => oc.column('user_id').doNothing())
    .execute();
  const row = await db().selectFrom('user_mfa').select(['secret_sealed', 'confirmed_at']).where('user_id', '=', userId).executeTakeFirstOrThrow();
  if (row.confirmed_at) throw new Error('Two-step sign-in is already on');
  const secret = open(row.secret_sealed);
  const label = encodeURIComponent(`${brand.name}:${email}`);
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(brand.name)}`;
  return { secret, qr: await QRCode.toString(uri, { type: 'svg', margin: 0 }) };
}

/** Accepts each time step once, so a code that was seen cannot be replayed. */
async function consumeTotp(userId: string, code: string, confirming: boolean): Promise<boolean> {
  const row = await db().selectFrom('user_mfa').select(['secret_sealed', 'confirmed_at']).where('user_id', '=', userId).executeTakeFirst();
  if (!row || Boolean(row.confirmed_at) === confirming) return false;
  const step = matchTotp(open(row.secret_sealed), code);
  if (step === null) return false;
  const updated = await db()
    .updateTable('user_mfa')
    .set(confirming ? { last_step: step, confirmed_at: new Date() } : { last_step: step })
    .where('user_id', '=', userId)
    .where('last_step', '<', String(step))
    .executeTakeFirst();
  return updated.numUpdatedRows === 1n;
}

/** Returns one-time recovery codes, shown once, or null for a wrong code. */
export async function confirmEnrolment(userId: string, code: string): Promise<string[] | null> {
  if (!(await consumeTotp(userId, code, true))) return null;
  const codes = Array.from({ length: 8 }, () =>
    randomBytes(8)
      .toString('hex')
      .replace(/(.{4})(?=.)/g, '$1-'),
  );
  await db().deleteFrom('user_recovery_codes').where('user_id', '=', userId).execute();
  await db()
    .insertInto('user_recovery_codes')
    .values(codes.map((c) => ({ user_id: userId, code_hash: sha256(`${userId}:${c}`) })))
    .execute();
  return codes;
}

export async function verifyMfa(userId: string, input: string): Promise<boolean> {
  const code = input.trim().toLowerCase();
  if (/^\d{6}$/.test(code)) return consumeTotp(userId, code, false);
  if (!/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/.test(code)) return false;
  const used = await db()
    .updateTable('user_recovery_codes')
    .set({ used_at: new Date() })
    .where('user_id', '=', userId)
    .where('code_hash', '=', sha256(`${userId}:${code}`))
    .where('used_at', 'is', null)
    .executeTakeFirst();
  return used.numUpdatedRows === 1n;
}

export async function disableMfa(userId: string) {
  await db().deleteFrom('user_recovery_codes').where('user_id', '=', userId).execute();
  await db().deleteFrom('user_mfa').where('user_id', '=', userId).execute();
}
