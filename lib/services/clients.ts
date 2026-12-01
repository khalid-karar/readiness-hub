import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { buildSearchText, slugify } from '@/lib/search-text';

export const clientInput = z.object({
  name: z.string().trim().min(1).max(120),
  nameAr: z.string().trim().max(120).optional().or(z.literal('')),
  shortCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, 'Short code must be 2-6 letters or digits'),
  sector: z.string().trim().max(80).optional().or(z.literal('')),
});
export type ClientInput = z.infer<typeof clientInput>;

export async function createClient(actorId: string, raw: ClientInput): Promise<{ ok: true; slug: string; id: string } | { ok: false; error: string }> {
  const parsed = clientInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  const v = parsed.data;
  const db = getDb();
  const [dupe] = await db.select({ id: schema.clients.id }).from(schema.clients).where(eq(schema.clients.shortCode, v.shortCode));
  if (dupe) return { ok: false, error: `Short code ${v.shortCode} is already used.` };
  let slug = slugify(v.name);
  for (let n = 2; (await db.select({ id: schema.clients.id }).from(schema.clients).where(eq(schema.clients.slug, slug))).length; n++) slug = `${slugify(v.name)}-${n}`;
  const [row] = await db
    .insert(schema.clients)
    .values({ name: v.name, nameAr: v.nameAr || null, shortCode: v.shortCode, sector: v.sector || null, slug, searchText: buildSearchText(v.name, v.nameAr, v.shortCode, v.sector) })
    .returning({ id: schema.clients.id });
  await audit({ actorId, clientId: row.id, entityType: 'client', entityId: row.id, action: 'client.created', diff: { name: v.name, shortCode: v.shortCode } });
  return { ok: true, slug, id: row.id };
}

export async function setClientStatus(actorId: string, clientId: string, status: 'ACTIVE' | 'ON_HOLD' | 'ARCHIVED'): Promise<void> {
  await getDb().update(schema.clients).set({ status }).where(eq(schema.clients.id, clientId));
  await audit({ actorId, clientId, entityType: 'client', entityId: clientId, action: `client.${status.toLowerCase()}` });
}

export async function togglePin(adminId: string, clientId: string): Promise<boolean> {
  const db = getDb();
  const removed = await db
    .delete(schema.pinnedClients)
    .where(and(eq(schema.pinnedClients.adminId, adminId), eq(schema.pinnedClients.clientId, clientId)))
    .returning();
  if (removed.length) return false;
  await db.insert(schema.pinnedClients).values({ adminId, clientId }).onConflictDoNothing();
  return true;
}

export async function addContact(actorId: string, clientId: string, c: { name: string; role?: string; email?: string; phone?: string }): Promise<void> {
  if (!c.name.trim()) return;
  await getDb().insert(schema.clientContacts).values({ clientId, name: c.name.trim(), role: c.role?.trim() || null, email: c.email?.trim() || null, phone: c.phone?.trim() || null });
  await audit({ actorId, clientId, entityType: 'client', entityId: clientId, action: 'client.contact_added' });
}

export async function recordView(adminId: string, e: { entityType: string; entityId: string; label: string; href: string }): Promise<void> {
  const db = getDb();
  await db.delete(schema.recentViews).where(and(eq(schema.recentViews.adminId, adminId), eq(schema.recentViews.entityId, e.entityId), eq(schema.recentViews.entityType, e.entityType)));
  await db.insert(schema.recentViews).values({ adminId, ...e });
  const old = await db.select({ id: schema.recentViews.id }).from(schema.recentViews).where(eq(schema.recentViews.adminId, adminId)).orderBy(schema.recentViews.viewedAt);
  const excess = old.slice(0, Math.max(0, old.length - 10));
  for (const r of excess) await db.delete(schema.recentViews).where(eq(schema.recentViews.id, r.id));
}
