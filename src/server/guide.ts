import 'server-only';
import { sql } from 'kysely';
import { minutes, TOURS } from '@/lib/guide/tours';
import { db } from './db';
import type { GuideScope } from './db/types';

export type GuideProgress = { welcomed: boolean; done: string[] };

/** Where this person is with Pip's guide for this job. Nothing saved yet means the welcome has not been shown. */
export async function readGuide(userId: string, scope: GuideScope): Promise<GuideProgress> {
  const row = await db()
    .selectFrom('guide_progress')
    .select(['welcomed_at', 'done'])
    .where('user_id', '=', userId)
    .where('scope', '=', scope)
    .executeTakeFirst();
  return { welcomed: Boolean(row?.welcomed_at), done: row?.done ?? [] };
}

/** The welcome was answered, either way. Asking twice changes nothing. */
export async function markWelcomed(userId: string, scope: GuideScope) {
  await db()
    .insertInto('guide_progress')
    .values({ user_id: userId, scope, welcomed_at: new Date() })
    .onConflict((oc) => oc.columns(['user_id', 'scope']).doUpdateSet({ welcomed_at: sql`coalesce(guide_progress.welcomed_at, now())`, updated_at: new Date() }))
    .execute();
}

/** A section was taken to its end. Each is kept once. Finishing one also counts as having seen the welcome. */
export async function markDone(userId: string, scope: GuideScope, section: string) {
  await db()
    .insertInto('guide_progress')
    .values({ user_id: userId, scope, welcomed_at: new Date(), done: [section] })
    .onConflict((oc) =>
      oc.columns(['user_id', 'scope']).doUpdateSet({
        done: sql`CASE WHEN ${section} = ANY(guide_progress.done) THEN guide_progress.done ELSE array_append(guide_progress.done, ${section}) END`,
        welcomed_at: sql`coalesce(guide_progress.welcomed_at, now())`,
        updated_at: new Date(),
      }),
    )
    .execute();
}

/** What the portal's Guide needs: this job's sections, in a few words each, and where the person is with them. */
export async function guideFor(userId: string, scope: GuideScope) {
  const progress = await readGuide(userId, scope);
  const list = TOURS[scope].map((s) => ({ id: s.id, title: s.title, sub: s.sub, minutes: minutes(s) }));
  return { scope, list, ...progress };
}
