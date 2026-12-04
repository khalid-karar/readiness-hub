import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { createAdmin } from '@/lib/admins';
import { createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { setItemCheck, updateItem } from '@/lib/services/items';
import { libraryEntryForItem } from '@/lib/library';
import { resetDb, seedKsia } from '../helpers/db';

let a1: string; let a2: string; let item: typeof schema.items.$inferSelect;

async function linkFakeEvidence(itemId: string, clientId: string, by: string) {
  const db = getDb();
  const [d] = await db.insert(schema.documents).values({ clientId, title: 'Signed policy', createdById: by } as typeof schema.documents.$inferInsert).returning();
  await db.insert(schema.itemEvidence).values({ itemId, documentId: d!.id });
}

beforeEach(async () => {
  await resetDb();
  const frameworkId = await seedKsia();
  await createAdmin(null, 'one@example.com', 'One');
  await createAdmin(null, 'two@example.com', 'Two');
  const admins = await getDb().select().from(schema.admins);
  a1 = admins.find((a) => a.email === 'one@example.com')!.id; a2 = admins.find((a) => a.email === 'two@example.com')!.id;
  const c = await createClient(a1, { name: 'Gate Co', shortCode: 'GATE' });
  if (!c.ok) throw new Error(c.error);
  const { engagementId } = await createEngagement({ clientId: c.id, frameworkId, name: 'L3', actorId: a1 });
  [item] = await getDb().select().from(schema.items).where(and(eq(schema.items.engagementId, engagementId), eq(schema.items.title, 'Approved Cybersecurity Policy')));
});

describe('quality gates', () => {
  it('maps the item to its library entry', async () => {
    expect((await libraryEntryForItem(item))?.ref).toBe('DOC-01');
  });

  it('blocks Ready for review without evidence and without every criterion ticked', async () => {
    expect((await updateItem(a1, item.id, { status: 'READY_FOR_REVIEW' })).error).toMatch(/evidence/);
    const [eng] = await getDb().select().from(schema.engagements).where(eq(schema.engagements.id, item.engagementId));
    await linkFakeEvidence(item.id, eng!.clientId, a1);
    expect((await updateItem(a1, item.id, { status: 'READY_FOR_REVIEW' })).error).toMatch(/Tick all/);
  });

  it('requires a second person to approve, and locks the checklist while in review', async () => {
    const [eng] = await getDb().select().from(schema.engagements).where(eq(schema.engagements.id, item.engagementId));
    await linkFakeEvidence(item.id, eng!.clientId, a1);
    const n = (await libraryEntryForItem(item))!.acceptance.length;
    for (let i = 0; i < n; i++) expect((await setItemCheck(a1, item.id, i, true)).ok).toBe(true);
    expect((await setItemCheck(a1, item.id, n, true)).ok).toBe(false);
    expect((await updateItem(a1, item.id, { status: 'APPROVED' })).error).toMatch(/Ready for review/);
    expect((await updateItem(a1, item.id, { status: 'READY_FOR_REVIEW' })).ok).toBe(true);
    expect((await setItemCheck(a1, item.id, 0, false)).ok).toBe(false);
    expect((await updateItem(a1, item.id, { status: 'APPROVED' })).error).toMatch(/second person/);
    expect((await updateItem(a2, item.id, { status: 'APPROVED' })).ok).toBe(true);
    const [after] = await getDb().select().from(schema.items).where(eq(schema.items.id, item.id));
    expect(after!.readyById).toBe(a1);
    expect(after!.approvedById).toBe(a2);
  });

  it('needs a written reason for Not applicable', async () => {
    expect((await updateItem(a1, item.id, { status: 'NOT_APPLICABLE' })).error).toMatch(/reason/);
    expect((await updateItem(a1, item.id, { status: 'NOT_APPLICABLE', notes: 'No OT at this client' })).ok).toBe(true);
  });
});
