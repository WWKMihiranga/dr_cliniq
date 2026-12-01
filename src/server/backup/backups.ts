import 'server-only';
import { rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sql } from 'kysely';
import { audit } from '../audit';
import { db } from '../db';
import { UserError } from '../errors';

export const folder = () => resolve(/* turbopackIgnore: true */ process.env.BACKUP_DIR || './backups');
export const pathOf = (name: string) => {
  if (!/^[\w.-]+\.nqb$/.test(name)) throw new Error('Unsafe file name');
  return join(/* turbopackIgnore: true */ folder(), name);
};

export async function listBackups() {
  const rows = await db()
    .selectFrom('backups as b')
    .leftJoin('users as u', 'u.id', 'b.requested_by')
    .selectAll('b')
    .select('u.name as by')
    .where('b.status', '<>', 'REMOVED')
    .orderBy('b.created_at', 'desc')
    .limit(100)
    .execute();
  return Promise.all(
    rows.map(async (r) => ({
      ...r,
      there:
        r.status === 'READY' && r.file_name
          ? await stat(/* turbopackIgnore: true */ pathOf(r.file_name)).then(
              (s) => String(s.size) === r.size_bytes,
              () => false,
            )
          : null,
    })),
  );
}

/** The last good one, for the warning at the top of the page. */
export async function lastGood(): Promise<Date | null> {
  const row = await db().selectFrom('backups').select('finished_at').where('status', '=', 'READY').orderBy('finished_at', 'desc').executeTakeFirst();
  return row?.finished_at ?? null;
}

export async function askForBackup(adminId: string, note: string | null): Promise<string> {
  const waiting = await db().selectFrom('backups').select('id').where('kind', '=', 'MANUAL').where('status', 'in', ['WAITING', 'RUNNING']).executeTakeFirst();
  if (waiting) throw new UserError('A backup is already being made.');
  const row = await db().insertInto('backups').values({ kind: 'MANUAL', requested_by: adminId, note }).returning('id').executeTakeFirstOrThrow();
  await audit({ actorId: adminId, action: 'backup.asked', targetType: 'backup', targetId: row.id });
  await sql`SELECT pg_notify('backup_due', '')`.execute(db());
  return row.id;
}

export async function removeBackup(adminId: string, id: string) {
  const good = await db().selectFrom('backups').select('id').where('status', '=', 'READY').orderBy('finished_at', 'desc').limit(1).executeTakeFirst();
  if (good?.id === id) throw new UserError('This is your newest good backup. Make another one first.');
  const row = await db().selectFrom('backups').select(['file_name', 'status']).where('id', '=', id).executeTakeFirst();
  if (!row || row.status === 'RUNNING') throw new UserError('This backup cannot be deleted now.');
  if (row.file_name) await rm(pathOf(row.file_name), { force: true });
  await db().updateTable('backups').set({ status: 'REMOVED' }).where('id', '=', id).execute();
  await audit({ actorId: adminId, action: 'backup.removed', targetType: 'backup', targetId: id });
}

export async function readyBackup(id: string) {
  const row = await db().selectFrom('backups').selectAll().where('id', '=', id).where('status', '=', 'READY').executeTakeFirst();
  return row?.file_name ? { ...row, file_name: row.file_name, path: pathOf(row.file_name) } : null;
}

export async function noteDownload(adminId: string, id: string) {
  await db().updateTable('backups').set({ downloaded_at: new Date() }).where('id', '=', id).execute();
  await audit({ actorId: adminId, action: 'backup.downloaded', targetType: 'backup', targetId: id });
}
