import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import type { ParsedFramework } from './framework-xlsx';

export type FrameworkMeta = { code: string; name: string; version: string; description?: string };

/** Idempotent: re-importing the same file updates rows in place and creates no duplicates. */
export async function commitFramework(meta: FrameworkMeta, parsed: ParsedFramework): Promise<{ frameworkId: string; created: number; updated: number }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    let [fw] = await tx.select().from(schema.frameworks).where(eq(schema.frameworks.code, meta.code));
    if (!fw) {
      [fw] = await tx.insert(schema.frameworks).values({ ...meta, description: meta.description ?? null }).returning();
    } else {
      await tx.update(schema.frameworks).set({ name: meta.name, version: meta.version, description: meta.description ?? null }).where(eq(schema.frameworks.id, fw.id));
    }
    const domainIds = new Map<number, string>();
    for (const d of parsed.domains) {
      const [row] = await tx
        .insert(schema.frameworkDomains)
        .values({ frameworkId: fw.id, number: d.number, name: d.name })
        .onConflictDoUpdate({ target: [schema.frameworkDomains.frameworkId, schema.frameworkDomains.number], set: { name: d.name } })
        .returning({ id: schema.frameworkDomains.id });
      domainIds.set(d.number, row.id);
    }
    let created = 0;
    let updated = 0;
    for (const r of parsed.requirements) {
      const values = {
        frameworkId: fw.id, domainId: r.domainNumber !== null ? domainIds.get(r.domainNumber) ?? null : null,
        kind: r.kind, ref: r.ref, title: r.title, docType: r.docType, classification: r.classification, itScope: r.itScope,
        relatedFrameworks: r.relatedFrameworks, defaultOwner: r.defaultOwner, screenshotsRequired: r.screenshotsRequired,
        mgmtApprovalRequired: r.mgmtApprovalRequired, issuer: r.issuer, system: r.system, guidance: r.guidance, sortOrder: r.sortOrder,
      };
      const existing = await tx
        .select({ id: schema.requirementTemplates.id })
        .from(schema.requirementTemplates)
        .where(and(eq(schema.requirementTemplates.frameworkId, fw.id), eq(schema.requirementTemplates.kind, r.kind), eq(schema.requirementTemplates.title, r.title)));
      const match = existing[0];
      if (match) {
        await tx.update(schema.requirementTemplates).set(values).where(eq(schema.requirementTemplates.id, match.id));
        updated++;
      } else {
        await tx.insert(schema.requirementTemplates).values(values);
        created++;
      }
    }
    return { frameworkId: fw.id, created, updated };
  });
}
