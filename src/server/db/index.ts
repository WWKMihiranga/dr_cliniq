import 'server-only';
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Platform } from './types';

type Pools = { app: pg.Pool; owner: pg.Pool | null };
const store = globalThis as typeof globalThis & { __pools?: Pools };

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run: npm run setup`);
  return value;
}

function pools(): Pools {
  store.__pools ??= { app: new pg.Pool({ connectionString: required('DATABASE_URL'), max: 10 }), owner: null };
  return store.__pools;
}

/** Schema owner. Only clinic provisioning may use it. */
export function ownerPool(): pg.Pool {
  const p = pools();
  p.owner ??= new pg.Pool({ connectionString: required('OWNER_DATABASE_URL'), max: 2 });
  return p.owner;
}

let client: Kysely<Platform> | null = null;
/** Platform tables, as the limited app role. */
export function db(): Kysely<Platform> {
  client ??= new Kysely<Platform>({ dialect: new PostgresDialect({ pool: pools().app }) }).withSchema('platform');
  return client;
}
