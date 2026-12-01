import { createInterface } from 'node:readline/promises';
import pg from 'pg';
import { email as emailRule, password as passwordRule } from '../src/lib/validation';
import { hashPassword } from '../src/server/auth/password';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const name = process.env.ADMIN_NAME ?? (await rl.question('Full name: '));
const email = emailRule.parse(process.env.ADMIN_EMAIL ?? (await rl.question('Email: ')));
const password = passwordRule.parse(process.env.ADMIN_PASSWORD ?? (await rl.question('Password (shown as you type): ')));
rl.close();
const client = new pg.Client({ connectionString: process.env.OWNER_DATABASE_URL });
await client.connect();
const taken = await client.query('SELECT 1 FROM platform.users WHERE email = $1', [email]);
if (taken.rowCount) {
  console.error('That email already has an account.');
  process.exitCode = 1;
} else {
  await client.query('BEGIN');
  const user = await client.query('INSERT INTO platform.users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', [
    name,
    email,
    await hashPassword(password),
  ]);
  await client.query('INSERT INTO platform.admins (user_id) VALUES ($1)', [user.rows[0].id]);
  await client.query('COMMIT');
  console.log(`Platform admin created: ${email}. You will set up two-step sign-in on first login.`);
}
await client.end();
