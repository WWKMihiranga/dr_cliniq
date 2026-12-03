import pg from 'pg';
import { quoteClinicSchema } from '../db/identifiers';
import { migrateAll, migrateClinic } from '../db/migrate';
import { type Contents, feed, parts, readBack } from './make';
import { ended, start, targetOf } from './tools';

async function pour(url: string, path: string, only?: string) {
  for await (const part of parts(path)) {
    if (only && !part.schemas.includes(only)) continue;
    const child = await start('pg_restore', targetOf(url), ['--no-owner', '--exit-on-error', '--single-transaction', ...(only ? ['-n', only] : [])], true);
    const end = ended(child);
    end.catch(() => {});
    if (!child.stdin) throw new Error('No input');
    child.stdout?.resume();
    await Promise.all([feed(part, child.stdin, end), end]);
    if (only) return;
  }
}

const connect = async (url: string) => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  return c;
};

/** Into an empty database only, so a restore can never write over live data. */
export async function restoreAll(ownerUrl: string, path: string): Promise<Contents> {
  const inside = await readBack(ownerUrl, path);
  const c = await connect(ownerUrl);
  try {
    const { rows } = await c.query(`SELECT 1 FROM pg_namespace WHERE nspname = 'platform' OR nspname LIKE 'clinic\\_%' LIMIT 1`);
    if (rows.length) throw new Error('That database is not empty. Restore into a new, empty database.');
    await c.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
    await c.query('CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public');
    await pour(ownerUrl, path);
    await migrateAll(ownerUrl);
    // Old sign-ins end, and nothing waiting from the past is sent again.
    await c.query('UPDATE platform.sessions SET revoked_at = NOW() WHERE revoked_at IS NULL');
    await c.query(`UPDATE platform.sms_jobs SET status = 'CANCELLED', updated_at = NOW() WHERE status = 'PENDING'`);
    await c.query(`UPDATE platform.sms_gateway SET mode = 'OFF' WHERE mode = 'LIVE'`);
    await c.query(`UPDATE platform.backups SET status = 'REMOVED' WHERE status IN ('WAITING', 'RUNNING')`);
    await c.query(`INSERT INTO platform.audit_log (action, metadata) VALUES ('backup.restored', $1)`, [
      JSON.stringify({ rows: inside.rows, clinics: inside.clinics }),
    ]);
  } finally {
    await c.end();
  }
  return inside;
}

/** Puts one clinic back as it was. Its present data is kept beside it under another name. */
export async function restoreClinic(ownerUrl: string, path: string, schemaName: string): Promise<{ kept: string }> {
  const schema = quoteClinicSchema(schemaName);
  const inside = await readBack(ownerUrl, path);
  if (!inside.tables.has(`${schemaName}.patients`)) throw new Error('That clinic is not in this backup.');
  const c = await connect(ownerUrl);
  const kept = `old_${schemaName}_${Date.now()}`.slice(0, 63);
  try {
    const t = (await c.query('SELECT id, status FROM platform.tenants WHERE schema_name = $1', [schemaName])).rows[0];
    if (!t) throw new Error('This clinic is not known here.');
    if (t.status !== 'SUSPENDED') throw new Error('Suspend the clinic first, so nobody is working in it.');
    await c.query(`ALTER SCHEMA ${schema} RENAME TO "${kept}"`);
    try {
      // Asking for one schema restores what is in it, but not the schema itself.
      await c.query(`CREATE SCHEMA ${schema}`);
      await pour(ownerUrl, path, schemaName);
      await c.query('BEGIN');
      await migrateClinic(c, schemaName);
      await c.query(`UPDATE platform.sms_jobs SET status = 'CANCELLED', updated_at = NOW() WHERE status = 'PENDING' AND tenant_id = $1`, [t.id]);
      await c.query(`INSERT INTO platform.audit_log (tenant_id, action, metadata) VALUES ($1, 'backup.clinic_restored', $2)`, [t.id, JSON.stringify({ kept })]);
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK');
      await c.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await c.query(`ALTER SCHEMA "${kept}" RENAME TO ${schema}`);
      throw error;
    }
  } finally {
    await c.end();
  }
  return { kept };
}
