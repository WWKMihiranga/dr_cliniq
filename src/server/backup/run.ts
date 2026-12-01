import 'server-only';
import { mkdir, rm } from 'node:fs/promises';
import { sql } from 'kysely';
import { TZ, today } from '@/lib/time';
import { db } from '../db';
import { folder, pathOf } from './backups';
import { makeBackup, readBack } from './make';
import { backupKey } from './vault';

// Only the worker uses this file.
const keepDays = () => Math.max(7, Number(process.env.BACKUP_KEEP_DAYS) || 30);
const TRIES = 3;
/** However old they are, the newest few are never removed by themselves. */
const ALWAYS_KEEP = 5;

/** Once a day after 2 in the morning. Running it often is harmless. */
export async function planDaily(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(now));
  if (hour < 2) return;
  await db()
    .insertInto('backups')
    .values({ kind: 'DAILY', day: today() })
    .onConflict((oc) => oc.doNothing())
    .execute();
}

const stamp = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

/** Makes one backup if one is due. Only one can run at a time, on any number of workers. */
export async function backupDue(): Promise<'none' | 'made' | 'failed'> {
  // A worker that was stopped half way leaves its row running.
  await db()
    .updateTable('backups')
    .set({ status: sql`CASE WHEN attempts >= ${TRIES} THEN 'FAILED' ELSE 'WAITING' END` as never, problem: 'The worker stopped before it finished.' })
    .where('status', '=', 'RUNNING')
    .where('started_at', '<', sql<Date>`now() - interval '3 hours'`)
    .execute();
  const job = await db()
    .updateTable('backups')
    .set({ status: 'RUNNING', started_at: new Date(), attempts: sql`attempts + 1`, problem: null })
    .where('id', '=', (eb) =>
      eb
        .selectFrom('backups')
        .select('id')
        .where('status', '=', 'WAITING')
        .where('next_attempt_at', '<=', sql<Date>`now()`)
        .orderBy('created_at')
        .limit(1)
        .forUpdate()
        .skipLocked(),
    )
    .returning(['id', 'attempts'])
    .executeTakeFirst()
    .catch((error) => {
      if ((error as { code?: string }).code === '23505') return undefined;
      throw error;
    });
  if (!job) return 'none';
  const name = `nirostiq-${stamp()}-${job.id.slice(0, 4)}.nqb`;
  try {
    const url = process.env.OWNER_DATABASE_URL;
    if (!url) throw new Error('OWNER_DATABASE_URL is missing for the worker.');
    backupKey();
    await mkdir(folder(), { recursive: true, mode: 0o700 });
    const made = await makeBackup(url, pathOf(name));
    const inside = await readBack(url, pathOf(name));
    const clinics = await db()
      .selectFrom('tenants')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('status', 'in', ['ACTIVE', 'SUSPENDED'])
      .executeTakeFirstOrThrow();
    if (!inside.tables.has('platform.users') || inside.clinics < clinics.n) throw new Error('Some data was missing when the file was read back.');
    await db()
      .updateTable('backups')
      .set({
        status: 'READY',
        finished_at: new Date(),
        file_name: name,
        size_bytes: made.size,
        sha256: made.sha256,
        clinics: inside.clinics,
        rows_count: inside.rows,
      })
      .where('id', '=', job.id)
      .execute();
    return 'made';
  } catch (error) {
    await rm(pathOf(name), { force: true });
    const over = job.attempts >= TRIES;
    await db()
      .updateTable('backups')
      .set({
        status: over ? 'FAILED' : 'WAITING',
        finished_at: over ? new Date() : null,
        next_attempt_at: new Date(Date.now() + job.attempts * 5 * 60_000),
        problem: (error instanceof Error ? error.message : 'Unknown problem').slice(0, 300),
      })
      .where('id', '=', job.id)
      .execute();
    console.error('Backup failed:', error instanceof Error ? error.message : error);
    return 'failed';
  }
}

/** Daily backups are kept for BACKUP_KEEP_DAYS. Manual ones stay until someone deletes them. */
export async function tidyBackups() {
  const newest = await db().selectFrom('backups').select('id').where('status', '=', 'READY').orderBy('finished_at', 'desc').limit(ALWAYS_KEEP).execute();
  const old = await db()
    .selectFrom('backups')
    .select(['id', 'file_name'])
    .where('kind', '=', 'DAILY')
    .where('status', '=', 'READY')
    .where('finished_at', '<', new Date(Date.now() - keepDays() * 86_400_000))
    .$if(newest.length > 0, (q) =>
      q.where(
        'id',
        'not in',
        newest.map((n) => n.id),
      ),
    )
    .execute();
  for (const o of old) {
    if (o.file_name) await rm(pathOf(o.file_name), { force: true });
    await db().updateTable('backups').set({ status: 'REMOVED' }).where('id', '=', o.id).execute();
  }
}
