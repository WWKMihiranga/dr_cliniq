import 'server-only';
import { Kysely, PostgresDialect, type RawBuilder, sql } from 'kysely';
import pg from 'pg';
import type { Clinic } from './clinic-types';
import { assertClinicSchema } from './identifiers';
import type { Platform } from './types';

// DATE stays a plain YYYY-MM-DD string. A JS Date would shift it by timezone.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export type Database = Platform & Clinic;

type Pools = { app: pg.Pool; owner: pg.Pool | null };
const store = globalThis as typeof globalThis & { __pools?: Pools };

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run: npm run setup`);
  return value;
}

function pool(name: string, max: number): pg.Pool {
  const made = new pg.Pool({ connectionString: required(name), max, connectionTimeoutMillis: 10_000 });
  // A database restart drops idle connections. Without this the whole program would stop; with it the next request reconnects.
  made.on('error', (error) => console.error('Database connection lost:', error.message));
  return made;
}

function pools(): Pools {
  store.__pools ??= { app: pool('DATABASE_URL', Number(process.env.DB_POOL) || 10), owner: null };
  return store.__pools;
}

/** Schema owner. Only clinic provisioning may use it. */
export function ownerPool(): pg.Pool {
  const p = pools();
  p.owner ??= pool('OWNER_DATABASE_URL', 2);
  return p.owner;
}

let client: Kysely<Database> | null = null;
function base(): Kysely<Database> {
  client ??= new Kysely<Database>({ dialect: new PostgresDialect({ pool: pools().app }) });
  return client;
}

/** Platform tables, as the limited app role. */
export function db(): Kysely<Database> {
  return base().withSchema('platform');
}

/** One clinic's private tables. The schema name always comes from the signed-in session. */
export function clinicDb(schema: string): Kysely<Database> {
  return base().withSchema(assertClinicSchema(schema));
}

/** Table reference for raw SQL, such as ${t('patients')}. */
export function tables(schema: string) {
  const safe = assertClinicSchema(schema);
  return (name: keyof Clinic) => sql.table(`${safe}.${name}`);
}

/**
 * Whole Sri Lanka days, written so an index on the time can be used:
 * the day's limits are turned into times once, instead of every row's time into a day.
 */
export const sinceDay = (column: RawBuilder<unknown>, day: string) => sql<boolean>`${column} >= (${day}::date::timestamp AT TIME ZONE 'Asia/Colombo')`;
export const untilDay = (column: RawBuilder<unknown>, day: string) => sql<boolean>`${column} < ((${day}::date + 1)::timestamp AT TIME ZONE 'Asia/Colombo')`;
export const onDays = (column: RawBuilder<unknown>, from: string, to: string) => sql<boolean>`(${sinceDay(column, from)} AND ${untilDay(column, to)})`;
