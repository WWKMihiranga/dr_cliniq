import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { quoteClinicSchema } from './identifiers';

const APP_ROLE = 'clinic_app';

function files(folder: string) {
  const dir = join(process.cwd(), 'db', folder);
  return readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
    .map((f) => ({ version: f.replace(/\.sql$/, ''), sql: readFileSync(join(dir, f), 'utf8') }));
}

async function grant(client: pg.ClientBase, schema: string) {
  await client.query(`GRANT USAGE ON SCHEMA ${schema} TO ${APP_ROLE}`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${APP_ROLE}`);
  await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${APP_ROLE}`);
}

/** Creates or upgrades one clinic schema. Runs in the caller's transaction. */
export async function migrateClinic(client: pg.ClientBase, schemaName: string): Promise<string[]> {
  const schema = quoteClinicSchema(schemaName);
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [schemaName]);
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  const exists = await client.query('SELECT to_regclass($1) AS t', [`${schema}.schema_migration`]);
  const done = new Set<string>();
  if (exists.rows[0].t) {
    for (const row of (await client.query(`SELECT version FROM ${schema}.schema_migration`)).rows) done.add(row.version);
  }
  const applied: string[] = [];
  for (const m of files('clinic')) {
    if (done.has(m.version)) continue;
    await client.query(m.sql.replaceAll('__SCHEMA__', schema));
    applied.push(m.version);
  }
  await grant(client, schema);
  // Added to, never rewritten: readings, later notes, money received or given back, and the histories.
  const kept = [
    'encounter_vitals',
    'clinical_addenda',
    'clinical_audit_events',
    'queue_events',
    'payments',
    'payment_refunds',
    'invoice_credit_notes',
    'billing_audit_events',
  ];
  await client.query(`REVOKE UPDATE, DELETE ON ${kept.map((t) => `${schema}.${t}`).join(', ')} FROM ${APP_ROLE}`);
  return applied;
}

export async function migrateAll(ownerUrl: string): Promise<{ platform: string[]; clinics: number }> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query('CREATE SCHEMA IF NOT EXISTS platform');
    await client.query('CREATE TABLE IF NOT EXISTS platform.schema_migration (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    for (const m of files('platform')) {
      await client.query('BEGIN');
      try {
        await client.query(`SELECT pg_advisory_xact_lock(hashtext('platform-migrations'))`);
        const seen = await client.query('SELECT 1 FROM platform.schema_migration WHERE version = $1', [m.version]);
        if (seen.rowCount === 0) {
          await client.query(m.sql);
          await client.query('INSERT INTO platform.schema_migration (version) VALUES ($1)', [m.version]);
          applied.push(m.version);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    await grant(client, 'platform');
    // Audit history can be added to and read, never changed, by the app.
    await client.query(`REVOKE UPDATE, DELETE ON platform.audit_log FROM ${APP_ROLE}`);
    await client.query(`REVOKE INSERT, UPDATE, DELETE ON platform.schema_migration FROM ${APP_ROLE}`);
    const clinics = await client.query(`SELECT schema_name FROM platform.tenants WHERE status IN ('ACTIVE', 'SUSPENDED')`);
    for (const row of clinics.rows) {
      await client.query('BEGIN');
      try {
        await migrateClinic(client, row.schema_name);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    return { platform: applied, clinics: clinics.rows.length };
  } finally {
    await client.end();
  }
}
