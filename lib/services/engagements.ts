import { and, asc, eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import type { ItScope } from '@/lib/db/schema';
import { buildSearchText } from '@/lib/search-text';
import { audit } from '@/lib/audit';

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

export function itemSearchText(i: { title: string; ref?: string | null; domainName?: string | null; domainNumber?: number | null; system?: string | null; issuer?: string | null; ownerText?: string | null; notes?: string | null; docType?: string | null }): string {
  return buildSearchText(i.title, i.ref, i.domainNumber ? `domain ${i.domainNumber}` : null, i.domainName, i.system, i.issuer, i.ownerText, i.docType, i.notes);
}

export type CreateEngagementInput = {
  clientId: string;
  frameworkId: string;
  name: string;
  startDate?: Date | null;
  targetDate?: Date | null;
  auditDate?: Date | null;
  /** Mark items in these IT scopes Not Applicable at creation (for example ['OT'] for clients without OT). */
  notApplicableScopes?: ItScope[];
  actorId?: string | null;
};

/** Copies a framework's requirement templates into per-client items. Template edits never touch live engagements. */
export async function createEngagement(input: CreateEngagementInput): Promise<{ engagementId: string; itemCount: number }> {
  const res = await createEngagementRows(input);
  const { ensureLibraryItems } = await import('@/lib/library');
  const added = await ensureLibraryItems(res.engagementId, input.actorId);
  return { engagementId: res.engagementId, itemCount: res.itemCount + added };
}

async function createEngagementRows(input: CreateEngagementInput): Promise<{ engagementId: string; itemCount: number }> {
  const db = getDb();
  return db.transaction(async (tx: Tx) => {
    const [client] = await tx.select().from(schema.clients).where(eq(schema.clients.id, input.clientId));
    if (!client) throw new Error('Client not found');
    const [fw] = await tx.select().from(schema.frameworks).where(eq(schema.frameworks.id, input.frameworkId));
    if (!fw) throw new Error('Framework not found');
    const [eng] = await tx
      .insert(schema.engagements)
      .values({
        clientId: input.clientId, frameworkId: input.frameworkId, name: input.name,
        startDate: input.startDate ?? null, targetDate: input.targetDate ?? null, auditDate: input.auditDate ?? null,
        searchText: buildSearchText(input.name, fw.name, fw.code, client.shortCode),
      })
      .returning({ id: schema.engagements.id });

    const templates = await tx
      .select({ t: schema.requirementTemplates, d: schema.frameworkDomains })
      .from(schema.requirementTemplates)
      .leftJoin(schema.frameworkDomains, eq(schema.frameworkDomains.id, schema.requirementTemplates.domainId))
      .where(eq(schema.requirementTemplates.frameworkId, input.frameworkId))
      .orderBy(asc(schema.requirementTemplates.sortOrder));

    const na = new Set(input.notApplicableScopes ?? []);
    const rows = templates.map(({ t, d }) => ({
      engagementId: eng.id, templateId: t.id, kind: t.kind,
      domainNumber: d?.number ?? null, domainName: d?.name ?? null, ref: t.ref, title: t.title,
      docType: t.docType, classification: t.classification, itScope: t.itScope, relatedFrameworks: t.relatedFrameworks,
      ownerText: t.defaultOwner, screenshotsRequired: t.screenshotsRequired, mgmtApprovalRequired: t.mgmtApprovalRequired,
      issuer: t.issuer, system: t.system, notes: t.guidance, sortOrder: t.sortOrder,
      status: (na.has(t.itScope) ? 'NOT_APPLICABLE' : 'NOT_STARTED') as 'NOT_APPLICABLE' | 'NOT_STARTED',
      searchText: itemSearchText({ title: t.title, ref: t.ref, domainName: d?.name, domainNumber: d?.number, system: t.system, issuer: t.issuer, ownerText: t.defaultOwner, docType: t.docType, notes: t.guidance }),
    }));
    for (let i = 0; i < rows.length; i += 200) await tx.insert(schema.items).values(rows.slice(i, i + 200));
    await audit({ actorId: input.actorId, clientId: input.clientId, entityType: 'engagement', entityId: eng.id, action: 'engagement.created', diff: { items: rows.length } }, tx as never);
    return { engagementId: eng.id, itemCount: rows.length };
  });
}

export async function setItemsNotApplicable(engagementId: string, scopes: ItScope[]): Promise<number> {
  const res = await getDb()
    .update(schema.items)
    .set({ status: 'NOT_APPLICABLE', updatedAt: new Date() })
    .where(and(eq(schema.items.engagementId, engagementId), inArray(schema.items.itScope, scopes)))
    .returning({ id: schema.items.id });
  return res.length;
}
