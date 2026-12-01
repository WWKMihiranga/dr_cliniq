import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { makeBackup, readBack } from '../src/server/backup/make';
import { restoreAll, restoreClinic } from '../src/server/backup/restore';

const [what, ...rest] = process.argv.slice(2);
const owner = process.env.OWNER_DATABASE_URL ?? '';
const usage = `
  npm run backup                                  make a backup now
  npm run backup -- check <file>                  read a backup file and say what is inside
  npm run backup -- restore <file> <database-url> restore everything into a new, empty database
  npm run backup -- clinic <file> <schema>        put one suspended clinic back as it was
  npm run backup -- drill                         make a backup, restore it into a throwaway database and compare`;
const file = () => {
  const f = rest[0] ?? '';
  if (!existsSync(f)) throw new Error(`File not found: ${f || '(none given)'}`);
  return resolve(f);
};
const show = (b: number) => (b > 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

async function make(dir = resolve(process.env.BACKUP_DIR || './backups')) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, `nirostiq-${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${randomBytes(2).toString('hex')}.nqb`);
  const made = await makeBackup(owner, path);
  const inside = await readBack(owner, path);
  console.log(`Made and read back: ${path}\n${show(made.size)}, ${inside.clinics} clinics, ${inside.rows} rows`);
  return { path, inside };
}

/** Uses the local superuser to make and drop a throwaway database. */
async function drill() {
  const password = process.env.DB_SUPERUSER_PASSWORD;
  if (!password) throw new Error('The drill needs DB_SUPERUSER_PASSWORD, so it runs on a local or staging database.');
  const { path, inside } = await make();
  const name = `restore_drill_${randomBytes(4).toString('hex')}`;
  const url = new URL(owner);
  const boss = new URL(owner);
  boss.username = 'postgres';
  boss.password = password;
  boss.pathname = '/postgres';
  const c = new pg.Client({ connectionString: boss.href });
  await c.connect();
  try {
    await c.query(`CREATE DATABASE ${name} OWNER ${url.username}`);
    url.pathname = `/${name}`;
    await restoreAll(url.href, path);
    const r = new pg.Client({ connectionString: url.href });
    await r.connect();
    const wrong: string[] = [];
    for (const [table, n] of inside.tables) {
      const [schema, t] = table.split('.');
      const now = Number((await r.query(`SELECT count(*) AS n FROM "${schema}"."${t}"`)).rows[0].n);
      // The restore itself adds one line to the history.
      if (now !== n + (table === 'platform.audit_log' ? 1 : 0)) wrong.push(`${table}: ${n} in the file, ${now} restored`);
    }
    await r.end();
    if (wrong.length) throw new Error(`The restored data is different:\n${wrong.join('\n')}`);
    console.log(`Restore drill passed: ${inside.tables.size} tables and ${inside.rows} rows came back exactly.`);
  } finally {
    await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await c.end();
  }
}

try {
  if (!owner) throw new Error('OWNER_DATABASE_URL is missing. Run: npm run setup');
  if (!what) await make();
  else if (what === 'check') {
    const inside = await readBack(owner, file());
    console.log(`Good backup: ${inside.clinics} clinics, ${inside.tables.size} tables, ${inside.rows} rows`);
  } else if (what === 'restore') {
    const url = rest[1];
    if (!url?.startsWith('postgres')) throw new Error('Give the address of a new, empty database.');
    const inside = await restoreAll(url, file());
    console.log(`Restored ${inside.clinics} clinics and ${inside.rows} rows. Everyone must sign in again. Live SMS is off until you turn it on.`);
  } else if (what === 'clinic') {
    const done = await restoreClinic(owner, file(), rest[1] ?? '');
    console.log(`Restored. The data from before is kept in ${done.kept}. Check it, then turn the clinic back on in Admin.`);
  } else if (what === 'drill') await drill();
  else console.log(usage);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (what === 'clinic') console.error('The clinic was left as it was.');
  if (what === 'restore') console.error('Live data was not touched. Drop the new database before trying again.');
  process.exitCode = 1;
}
