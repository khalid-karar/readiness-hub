// Reviewed requirement libraries by framework code, and the item <-> library ref mapping.
import { and, asc, eq, lt, sql } from 'drizzle-orm';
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
export async function libraryEntryForItem(item: { id: string; engagementId: string; kind: keyof typeof PREFIX; sortOrder: number }): Promise<LibraryEntry | null> {
  const lib = await libraryForEngagement(item.engagementId);
  if (!lib) return null;
  const [r] = await getDb().select({ n: sql<number>`count(*)::int` }).from(schema.items)
    .where(and(eq(schema.items.engagementId, item.engagementId), eq(schema.items.kind, item.kind), lt(schema.items.sortOrder, item.sortOrder)));
  const ref = `${PREFIX[item.kind]}-${String((r?.n ?? 0) + 1).padStart(2, '0')}`;
  return lib.entries.find((e) => e.ref === ref) ?? null;
}

/** Map of library ref -> item for a whole engagement. */
export async function itemsByRef(engagementId: string) {
  const rows = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId)).orderBy(asc(schema.items.sortOrder));
  const n: Record<string, number> = {};
  const map = new Map<string, (typeof rows)[number]>();
  for (const r of rows) { const p = PREFIX[r.kind]; n[p] = (n[p] ?? 0) + 1; map.set(`${p}-${String(n[p]).padStart(2, '0')}`, r); }
  return map;
}
