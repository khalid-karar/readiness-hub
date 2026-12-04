import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { ITEM_STATUSES, PRIORITIES } from '@/lib/db/schema';
import { audit } from '@/lib/audit';
import { itemSearchText } from '@/lib/services/engagements';
import { libraryEntryForItem } from '@/lib/library';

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

type Item = typeof schema.items.$inferSelect;

/**
 * Quality gates (the promise: nothing reaches Approved unless it would survive an auditor).
 * - Ready for review: every acceptance criterion ticked and at least one evidence file linked.
 * - Approved: only from Ready for review, and by a different person than the one who marked it ready.
 * - Not applicable: needs a written justification in Notes.
 */
async function checkGates(item: Item, next: string, actorId: string, notes: string | null | undefined): Promise<string | null> {
  if (next === item.status) return null;
  if (next === 'NOT_APPLICABLE') {
    const reason = (notes ?? item.notes ?? '').trim();
    const [t] = item.templateId ? await getDb().select({ g: schema.requirementTemplates.guidance }).from(schema.requirementTemplates).where(eq(schema.requirementTemplates.id, item.templateId)) : [];
    if (!reason || reason === (t?.g ?? '').trim()) return 'Write the reason it does not apply in Notes before marking it Not applicable.';
  }
  if (next === 'READY_FOR_REVIEW') {
    const db = getDb();
    const [{ n: files } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.itemEvidence).where(eq(schema.itemEvidence.itemId, item.id));
    if (!files) return 'Attach at least one evidence file before marking it Ready for review.';
    const entry = await libraryEntryForItem(item);
    if (entry) {
      const [{ n: ticked } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.itemChecks).where(eq(schema.itemChecks.itemId, item.id));
      if (ticked < entry.acceptance.length) return `Tick all ${entry.acceptance.length} acceptance criteria before marking it Ready for review (${ticked} ticked).`;
    }
  }
  if (next === 'APPROVED') {
    if (item.status !== 'READY_FOR_REVIEW') return 'Only items that are Ready for review can be approved.';
    if (item.readyById === actorId) return 'A second person must approve: you marked this item Ready for review.';
  }
  return null;
}

export async function updateItem(actorId: string, itemId: string, rawPatch: Record<string, unknown>, ip: string | null = null, opts: { enforceGates?: boolean } = {}): Promise<{ ok: boolean; error?: string }> {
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
  if (changed.status && opts.enforceGates !== false) {
    const err = await checkGates(before.item, String(patch.status), actorId, patch.notes as string | null | undefined);
    if (err) return { ok: false, error: err };
  }
  if (changed.status) {
    const now = new Date();
    const to = patch.status;
    Object.assign(patch, {
      readyById: to === 'READY_FOR_REVIEW' ? actorId : to === 'APPROVED' ? before.item.readyById : null,
      readyAt: to === 'READY_FOR_REVIEW' ? now : to === 'APPROVED' ? before.item.readyAt : null,
      approvedById: to === 'APPROVED' ? actorId : null,
      approvedAt: to === 'APPROVED' ? now : null,
    });
  }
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

/** Tick or untick one acceptance criterion. Locked once the item is Ready for review or Approved. */
export async function setItemCheck(actorId: string, itemId: string, criterion: number, checked: boolean, ip: string | null = null): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  const [row] = await db.select({ item: schema.items, clientId: schema.engagements.clientId }).from(schema.items)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.items.engagementId)).where(eq(schema.items.id, itemId));
  if (!row) return { ok: false, error: 'Item not found' };
  if (row.item.status === 'READY_FOR_REVIEW' || row.item.status === 'APPROVED') return { ok: false, error: 'Move the item back to In progress to change its checklist.' };
  const entry = await libraryEntryForItem(row.item);
  if (!entry || !Number.isInteger(criterion) || criterion < 0 || criterion >= entry.acceptance.length) return { ok: false, error: 'Unknown criterion' };
  if (checked) await db.insert(schema.itemChecks).values({ itemId, criterion, checkedById: actorId }).onConflictDoNothing();
  else await db.delete(schema.itemChecks).where(and(eq(schema.itemChecks.itemId, itemId), eq(schema.itemChecks.criterion, criterion)));
  await audit({ actorId, clientId: row.clientId, entityType: 'item', entityId: itemId, action: checked ? 'item.criterion_checked' : 'item.criterion_unchecked', diff: { criterion, text: entry.acceptance[criterion] }, ip });
  return { ok: true };
}
