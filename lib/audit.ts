import { getDb, schema } from '@/lib/db';
import type { DB } from '@/lib/db';

export type AuditInput = {
  actorId?: string | null;
  clientId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  diff?: unknown;
  ip?: string | null;
};

/** Append-only audit trail. Never log secrets (OTP codes, tokens, URLs). */
export async function audit(input: AuditInput, db: DB = getDb()): Promise<void> {
  await db.insert(schema.activityLog).values({
    actorId: input.actorId ?? null,
    clientId: input.clientId ?? null,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    action: input.action,
    diff: input.diff ?? null,
    ip: input.ip ?? null,
  });
}
