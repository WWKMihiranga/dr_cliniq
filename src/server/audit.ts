import 'server-only';
import { db } from './db';

export async function audit(entry: {
  actorId?: string;
  tenantId?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}) {
  await db()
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
