import { and, count, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { normalizeEmail, revokeAllSessions } from '@/lib/auth';

export type Result = { ok: true } | { ok: false; error: string };

export async function createAdmin(actorId: string | null, rawEmail: string, name: string, ip: string | null = null): Promise<Result> {
  const email = normalizeEmail(rawEmail);
  const cleanName = name.trim();
  if (!email) return { ok: false, error: 'Enter a valid email address.' };
  if (!cleanName) return { ok: false, error: 'Enter a name.' };
  const db = getDb();
  const [existing] = await db.select().from(schema.admins).where(eq(schema.admins.email, email));
  if (existing) return { ok: false, error: 'An admin with this email already exists.' };
  const [created] = await db
    .insert(schema.admins)
    .values({ email, name: cleanName, createdById: actorId })
    .returning({ id: schema.admins.id });
  await audit({ actorId, entityType: 'admin', entityId: created.id, action: 'admin.created', diff: { email }, ip });
  return { ok: true };
}

export async function deactivateAdmin(actorId: string, targetId: string, ip: string | null = null): Promise<Result> {
  if (actorId === targetId) return { ok: false, error: 'You cannot deactivate yourself.' };
  const db = getDb();
  const [target] = await db.select().from(schema.admins).where(eq(schema.admins.id, targetId));
  if (!target) return { ok: false, error: 'Admin not found.' };
  if (!target.isActive) return { ok: true };
  const [active] = await db.select({ n: count() }).from(schema.admins).where(eq(schema.admins.isActive, true));
  if ((active?.n ?? 0) <= 1) return { ok: false, error: 'The last active admin cannot be deactivated.' };
  await db.update(schema.admins).set({ isActive: false }).where(eq(schema.admins.id, targetId));
  await revokeAllSessions(targetId);
  await audit({ actorId, entityType: 'admin', entityId: targetId, action: 'admin.deactivated', ip });
  return { ok: true };
}

export async function reactivateAdmin(actorId: string, targetId: string, ip: string | null = null): Promise<Result> {
  const db = getDb();
  const res = await db
    .update(schema.admins)
    .set({ isActive: true })
    .where(and(eq(schema.admins.id, targetId), eq(schema.admins.isActive, false)))
    .returning({ id: schema.admins.id });
  if (res.length) await audit({ actorId, entityType: 'admin', entityId: targetId, action: 'admin.reactivated', ip });
  return { ok: true };
}

/** Creates the first admin from BOOTSTRAP_ADMIN_EMAIL when none exist. */
export async function ensureBootstrapAdmin(): Promise<string | null> {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  if (!email) return null;
  const [row] = await getDb().select({ n: count() }).from(schema.admins);
  if ((row?.n ?? 0) > 0) return null;
  const res = await createAdmin(null, email, 'Administrator');
  return res.ok ? normalizeEmail(email) : null;
}
