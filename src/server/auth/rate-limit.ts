import 'server-only';
import { sql } from 'kysely';
import { headers } from 'next/headers';
import { db } from '../db';
import { sha256 } from './crypto';

export async function clientIp(): Promise<string> {
  if (process.env.TRUST_PROXY !== '1') return 'direct';
  return (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

/** Fixed window kept in Postgres so every server instance shares it. Returns false when over the limit. */
export async function allow(scope: string, id: string, limit: number, windowSeconds: number): Promise<boolean> {
  const key = `${scope}:${sha256(id)}`;
  const fresh = sql<boolean>`rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})`;
  const row = await db()
    .insertInto('rate_limits')
    .values({ key, window_start: sql`now()`, hits: 1 })
    .onConflict((oc) =>
      oc.column('key').doUpdateSet({
        hits: sql`CASE WHEN ${fresh} THEN 1 ELSE rate_limits.hits + 1 END`,
        window_start: sql`CASE WHEN ${fresh} THEN now() ELSE rate_limits.window_start END`,
      }),
    )
    .returning('hits')
    .executeTakeFirstOrThrow();
  return row.hits <= limit;
}

export async function clearLimit(scope: string, id: string): Promise<void> {
  await db()
    .deleteFrom('rate_limits')
    .where('key', '=', `${scope}:${sha256(id)}`)
    .execute();
}
