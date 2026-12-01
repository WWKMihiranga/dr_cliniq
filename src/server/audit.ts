import 'server-only';
import type { Kysely } from 'kysely';
import { type Database, db } from './db';

export async function audit(
  entry: {
    actorId?: string;
    tenantId?: string;
    action: string;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
  },
  within?: Kysely<Database>,
) {
  await (within?.withSchema('platform') ?? db())
    .insertInto('audit_log')
    .values({
      actor_id: entry.actorId ?? null,
      tenant_id: entry.tenantId ?? null,
      action: entry.action,
      target_type: entry.targetType ?? null,
      target_id: entry.targetId ?? null,
      metadata: JSON.stringify(entry.metadata ?? {}),
    })
    .execute();
}
