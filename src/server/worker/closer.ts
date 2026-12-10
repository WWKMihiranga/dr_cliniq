import 'server-only';
import { sql } from 'kysely';
import { lastDayOf, today } from '@/lib/time';
import { clinicDb, db } from '../db';
import type { SessionStatus } from '../db/clinic-types';
import { endSession } from '../queue/queue';

const RUNNING: SessionStatus[] = ['OPEN', 'PAUSED', 'DELAYED'];

/**
 * Ends sessions staff forgot. After the end time when nobody is left, and after midnight whatever happened.
 * A patient still called or with the doctor is left for staff until the day is over.
 * A session nobody opened is ended the same way, but only if it ended after this rule was installed:
 * older history is left exactly as it was.
 */
export async function closeForgotten(): Promise<number> {
  const clinics = await db().selectFrom('tenants').select(['id', 'schema_name', 'clinic_name']).where('status', '=', 'ACTIVE').execute();
  // Until migration 008 has run there is no mark: sessions nobody opened are then left alone, as before.
  const mark = await db()
    .selectFrom('release_marks')
    .select('since')
    .where('name', '=', 'close_unopened_sessions')
    .executeTakeFirst()
    .catch(() => undefined);
  let closed = 0;
  for (const c of clinics) {
    const ctx = { tenantId: c.id, schema: c.schema_name, clinicName: c.clinic_name, userId: null };
    try {
      const due = await clinicDb(c.schema_name)
        .selectFrom('consultation_sessions as s')
        .select(['s.id'])
        .where('s.end_at', '<=', new Date())
        .where((eb) => eb.or([eb('s.status', 'in', RUNNING), ...(mark ? [eb.and([eb('s.status', '=', 'SCHEDULED'), eb('s.end_at', '>', mark.since)])] : [])]))
        .execute();
      for (const { id } of due) {
        closed += await clinicDb(c.schema_name)
          .transaction()
          .execute(async (tx) => {
            const s = await tx
              .selectFrom('consultation_sessions')
              .select(['status', 'local_date', 'end_at'])
              .where('id', '=', id)
              .forUpdate()
              .skipLocked()
              .executeTakeFirst();
            if (!s || !(RUNNING.includes(s.status) || s.status === 'SCHEDULED')) return 0;
            const left = await tx
              .selectFrom('queue_entries')
              .select(['state'])
              .where('session_id', '=', id)
              .where('state', 'in', ['WAITING', 'CALLED', 'IN_SERVICE', 'HELD'])
              .execute();
            if (left.length && lastDayOf(s) >= today()) return 0;
            // After midnight, someone who was with the doctor was seen; someone only called was not.
            await tx
              .updateTable('queue_entries')
              .set({ state: 'COMPLETED', finished_at: new Date(), updated_at: new Date(), version: sql`version + 1` })
              .where('session_id', '=', id)
              .where('state', '=', 'IN_SERVICE')
              .execute();
            await tx
              .updateTable('queue_entries')
              .set({ state: 'SKIPPED', updated_at: new Date(), version: sql`version + 1` })
              .where('session_id', '=', id)
              .where('state', '=', 'CALLED')
              .execute();
            await endSession(tx, ctx, id, s.status === 'SCHEDULED' ? { automatic: true, neverOpened: true } : { automatic: true });
            return 1;
          });
      }
    } catch (error) {
      console.error('Could not close sessions for a clinic', c.id, error instanceof Error ? error.message : error);
    }
  }
  return closed;
}

export async function tidy() {
  await db().deleteFrom('rate_limits').where('window_start', '<', sql<Date>`now() - interval '2 days'`).execute();
  await db().deleteFrom('password_resets').where('expires_at', '<', sql<Date>`now() - interval '30 days'`).execute();
  await db().deleteFrom('password_codes').where('expires_at', '<', sql<Date>`now()`).execute();
  await db().deleteFrom('tracking_tokens').where('expires_at', '<', sql<Date>`now() - interval '30 days'`).execute();
  await db().deleteFrom('sessions').where('expires_at', '<', sql<Date>`now() - interval '30 days'`).execute();
}
