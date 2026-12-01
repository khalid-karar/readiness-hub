import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { ITEM_STATUSES, PRIORITIES } from '@/lib/db/schema';
import { audit } from '@/lib/audit';
import { itemSearchText } from '@/lib/services/engagements';

const date = z.preprocess((v) => (v === '' || v === null || v === undefined ? null : new Date(String(v))), z.date().nullable());
const text = z.string().trim().max(4000).transform((v) => (v === '' ? null : v));

export const itemPatch = z.object({
  status: z.enum(ITEM_STATUSES),
  priority: z.enum(PRIORITIES),
  dueDate: date,
  assigneeAdminId: z.string().trim().transform((v) => (v === '' ? null : v)),
  ownerText: text,
  gapAction: text,
  notes: text,
  issuer: text,
  issueDate: date,
  expiryDate: date,
  mgmtApprovedAt: date,
  companyNameVisible: z.enum(['', 'yes', 'no']).transform((v) => (v === '' ? null : v === 'yes')),
  evidenceDateVisible: z.enum(['', 'yes', 'no']).transform((v) => (v === '' ? null : v === 'yes')),
}).partial();
export type ItemPatch = z.infer<typeof itemPatch>;

export async function updateItem(actorId: string, itemId: string, rawPatch: Record<string, unknown>, ip: string | null = null): Promise<{ ok: boolean; error?: string }> {
  const parsed = itemPatch.safeParse(rawPatch);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
  if (!Object.keys(patch).length) return { ok: true };
  const db = getDb();
  const [before] = await db
    .select({ item: schema.items, clientId: schema.engagements.clientId })
    .from(schema.items)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.items.engagementId))
    .where(eq(schema.items.id, itemId));
  if (!before) return { ok: false, error: 'Item not found' };
  const changed: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, v] of Object.entries(patch)) {
    const old = (before.item as Record<string, unknown>)[k];
    const same = old instanceof Date && v instanceof Date ? old.getTime() === v.getTime() : old === v;
    if (!same) changed[k] = { from: old ?? null, to: v };
  }
  if (!Object.keys(changed).length) return { ok: true };
  const merged = { ...before.item, ...patch };
  await db.update(schema.items).set({ ...patch, updatedAt: new Date(), searchText: itemSearchText(merged) }).where(eq(schema.items.id, itemId));
  await audit({ actorId, clientId: before.clientId, entityType: 'item', entityId: itemId, action: changed.status ? 'item.status_changed' : 'item.updated', diff: changed, ip });
  return { ok: true };
}

export async function bulkUpdateItems(actorId: string, ids: string[], rawPatch: Record<string, unknown>, ip: string | null = null): Promise<number> {
  const unique = [...new Set(ids)].slice(0, 500);
  if (!unique.length) return 0;
  const owned = await getDb().select({ id: schema.items.id }).from(schema.items).where(inArray(schema.items.id, unique));
  let n = 0;
  for (const r of owned) if ((await updateItem(actorId, r.id, rawPatch, ip)).ok) n++;
  return n;
}
