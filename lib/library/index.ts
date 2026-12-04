// Reviewed requirement libraries by framework code, and the item <-> library ref mapping.
import { and, asc, eq, lt, notLike, or, isNull, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { library, type Library, type LibraryEntry } from '@/lib/library/schema';
import ksiaL3 from '@/seed/library/ksia-l3-v2.json';

export const LIBRARIES: Record<string, Library> = { 'KSIA-L3-V2': library.parse(ksiaL3) };

const PREFIX = { DOCUMENT: 'DOC', CERTIFICATE: 'CERT', TECH_EVIDENCE: 'TECH' } as const;

export async function libraryForEngagement(engagementId: string): Promise<Library | null> {
  const [row] = await getDb().select({ code: schema.frameworks.code }).from(schema.engagements)
    .innerJoin(schema.frameworks, eq(schema.frameworks.id, schema.engagements.frameworkId))
    .where(eq(schema.engagements.id, engagementId));
  return row ? LIBRARIES[row.code] ?? null : null;
}

/** Library ref for one item: DOC/CERT/TECH plus its position within its kind (source workbook order). */
export async function libraryEntryForItem(item: { id: string; engagementId: string; kind: keyof typeof PREFIX; sortOrder: number; ref?: string | null }): Promise<LibraryEntry | null> {
  const lib = await libraryForEngagement(item.engagementId);
  if (!lib) return null;
  if (isAddedRef(item.ref)) return lib.entries.find((e) => e.ref === item.ref) ?? null;
  const [r] = await getDb().select({ n: sql<number>`count(*)::int` }).from(schema.items)
    .where(and(eq(schema.items.engagementId, item.engagementId), eq(schema.items.kind, item.kind), lt(schema.items.sortOrder, item.sortOrder),
      or(isNull(schema.items.ref), notLike(schema.items.ref, 'SUP-%'))));
  const ref = `${PREFIX[item.kind]}-${String((r?.n ?? 0) + 1).padStart(2, '0')}`;
  return lib.entries.find((e) => e.ref === ref) ?? null;
}

/** Map of library ref -> item for a whole engagement. */
export async function itemsByRef(engagementId: string) {
  const rows = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId)).orderBy(asc(schema.items.sortOrder));
  const n: Record<string, number> = {};
  const map = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    if (isAddedRef(r.ref)) { map.set(r.ref!, r); continue; }
    const p = PREFIX[r.kind]; n[p] = (n[p] ?? 0) + 1; map.set(`${p}-${String(n[p]).padStart(2, '0')}`, r);
  }
  return map;
}

/** Items we added on top of the source workbook (SUP-xx) carry their library ref directly. */
export function isAddedRef(ref: string | null | undefined): boolean {
  return !!ref && /^SUP-\d+$/.test(ref);
}

/**
 * Creates tracker items for library entries we added on top of the framework workbook (origin ADDED),
 * so they can take evidence and be approved like any other item. Idempotent.
 */
export async function ensureLibraryItems(engagementId: string, actorId?: string | null): Promise<number> {
  const lib = await libraryForEngagement(engagementId);
  if (!lib) return 0;
  const db = getDb();
  const rows = await db.select({ ref: schema.items.ref, sortOrder: schema.items.sortOrder }).from(schema.items).where(eq(schema.items.engagementId, engagementId));
  const have = new Set(rows.map((r) => r.ref));
  let next = rows.reduce((m, r) => Math.max(m, r.sortOrder), 0) + 1;
  const add = lib.entries.filter((e) => e.origin === 'ADDED' && !have.has(e.ref));
  if (!add.length) return 0;
  const { itemSearchText } = await import('@/lib/services/engagements');
  await db.insert(schema.items).values(add.map((e) => ({
    engagementId, kind: e.kind, ref: e.ref, title: e.title, domainNumber: e.domain || null, domainName: null,
    ownerText: e.clientOwner ?? null, sortOrder: next++, status: 'NOT_STARTED' as const,
    searchText: itemSearchText({ title: e.title, ref: e.ref, ownerText: e.clientOwner ?? null }),
  })));
  const [eng] = await db.select({ clientId: schema.engagements.clientId }).from(schema.engagements).where(eq(schema.engagements.id, engagementId));
  const { audit } = await import('@/lib/audit');
  await audit({ actorId: actorId ?? null, clientId: eng?.clientId ?? null, entityType: 'engagement', entityId: engagementId, action: 'engagement.items_added', diff: { refs: add.map((e) => e.ref) } });
  return add.length;
}
