import pg from 'pg';
import { migrateAll } from '@/server/db/migrate';

process.loadEnvFile('.env');
const app = process.env.TEST_DATABASE_URL;
const owner = process.env.TEST_OWNER_DATABASE_URL;
if (!app?.endsWith('_test') || !owner?.endsWith('_test')) throw new Error('Integration tests only run on the _test database');
process.env.DATABASE_URL = app;
process.env.OWNER_DATABASE_URL = owner;
await sweep(owner);
await migrateAll(owner);

/** Every run leaves made-up clinics behind. When there are many, they are removed so the tests stay quick. */
async function sweep(url: string) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    if ((await c.query('SELECT current_database() AS d')).rows[0].d !== 'kallistiq_clinic_test') return;
    const { rows } = await c.query(`SELECT nspname FROM pg_namespace WHERE nspname ~ '^(old_)?clinic_'`);
    if (rows.length < 80) return;
    for (const r of rows) await c.query(`DROP SCHEMA "${r.nspname}" CASCADE`);
    await c.query('TRUNCATE platform.registrations, platform.tenants, platform.users, platform.backups CASCADE');
  } finally {
    await c.end();
  }
}
