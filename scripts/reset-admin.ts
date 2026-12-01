// For a platform admin who cannot get in: new password, two-step sign in set up again, signed out everywhere.
import { createInterface } from 'node:readline/promises';
import pg from 'pg';
import { email as emailRule, password as passwordRule } from '../src/lib/validation';
import { hashPassword } from '../src/server/auth/password';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const email = emailRule.parse(process.env.ADMIN_EMAIL ?? (await rl.question('Email: ')));
const password = passwordRule.parse(process.env.ADMIN_PASSWORD ?? (await rl.question('New password (shown as you type): ')));
rl.close();
const c = new pg.Client({ connectionString: process.env.OWNER_DATABASE_URL });
await c.connect();
try {
  await c.query('BEGIN');
  const u = (await c.query('SELECT u.id FROM platform.users u JOIN platform.admins a ON a.user_id = u.id WHERE u.email = $1 FOR UPDATE OF u', [email])).rows[0];
  if (!u) throw new Error('There is no platform admin with that email.');
  await c.query('UPDATE platform.users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [u.id, await hashPassword(password)]);
  await c.query('DELETE FROM platform.user_recovery_codes WHERE user_id = $1', [u.id]);
  await c.query('DELETE FROM platform.user_mfa WHERE user_id = $1', [u.id]);
  await c.query('UPDATE platform.sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
  await c.query(`INSERT INTO platform.audit_log (actor_id, action, target_type, target_id) VALUES ($1, 'admin.reset', 'user', $2)`, [u.id, u.id]);
  await c.query('COMMIT');
  console.log('Done. Sign in with the new password; you will set up two-step sign in again.');
} catch (error) {
  await c.query('ROLLBACK');
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await c.end();
}
