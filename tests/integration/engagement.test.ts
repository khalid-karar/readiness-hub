import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, getPool, schema } from '@/lib/db';
import { createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { bulkUpdateItems, updateItem } from '@/lib/services/items';
import { uploadEvidence } from '@/lib/services/documents';
import { createTask, setTaskStatus } from '@/lib/services/tasks';
import { createAdmin } from '@/lib/admins';
import { resetDb, seedKsia } from '../helpers/db';

let adminId: string;
let clientId: string;
let frameworkId: string;
const pdf = (s: string) => Buffer.from(`%PDF-1.7\n${s}`);

beforeAll(async () => { await resetDb(); });
beforeEach(async () => {
  await resetDb();
  frameworkId = await seedKsia();
  await createAdmin(null, 'a@example.com', 'A');
  adminId = (await getDb().select().from(schema.admins))[0].id;
  const c = await createClient(adminId, { name: 'Acme Bank', nameAr: 'بنك أكمي', shortCode: 'acme', sector: 'Banking' });
  if (!c.ok) throw new Error(c.error);
  clientId = c.id;
});

describe('clients', () => {
  it('uppercases the short code and rejects duplicates', async () => {
    const dup = await createClient(adminId, { name: 'Another', shortCode: 'ACME' });
    expect(dup.ok).toBe(false);
    const bad = await createClient(adminId, { name: 'X', shortCode: 'a b' });
    expect(bad.ok).toBe(false);
  });
  it('generates unique slugs for similar names', async () => {
    const c2 = await createClient(adminId, { name: 'Acme Bank', shortCode: 'ACM2' });
    expect(c2.ok && c2.slug).toBe('acme-bank-2');
  });
});

describe('engagements', () => {
  it('copies 108 framework requirements plus our 3 ISO 27001 items, grouped by 21 domains', async () => {
    const { engagementId, itemCount } = await createEngagement({ clientId, frameworkId, name: 'KSIA L3 V2 – 2026', actorId: adminId });
    expect(itemCount).toBe(111);
    const items = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId));
    expect(new Set(items.map((i) => i.domainNumber).filter((n) => n !== null)).size).toBe(21);
    expect(items.every((i) => i.status === 'NOT_STARTED')).toBe(true);
    expect(items.filter((i) => i.ref?.startsWith('SUP-')).map((i) => i.ref).sort()).toEqual(['SUP-01', 'SUP-02', 'SUP-03']);
  });

  it('maps the added items to their library entries and backfills idempotently', async () => {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E' });
    const { itemsByRef, ensureLibraryItems, libraryEntryForItem } = await import('@/lib/library');
    const map = await itemsByRef(engagementId);
    expect(map.get('SUP-02')?.title).toBe('ISMS internal audit report');
    expect(map.get('DOC-01')?.ref).not.toMatch(/^SUP/);
    const sup = map.get('SUP-01')!;
    expect((await libraryEntryForItem(sup))?.ref).toBe('SUP-01');
    expect((await libraryEntryForItem(map.get('DOC-76')!))?.ref).toBe('DOC-76');
    await getPool().query("delete from items where engagement_id=$1 and ref='SUP-03'", [engagementId]);
    expect(await ensureLibraryItems(engagementId)).toBe(1);
    expect(await ensureLibraryItems(engagementId)).toBe(0);
  });

  it('can mark OT items Not Applicable at creation', async () => {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E', notApplicableScopes: ['OT', 'IT_OT'] });
    const { rows } = await getPool().query("select count(*)::int n from items where engagement_id=$1 and status='NOT_APPLICABLE'", [engagementId]);
    expect(rows[0].n).toBeGreaterThan(0);
  });

  it('template edits never change live engagement items', async () => {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E' });
    await getPool().query("update requirement_templates set title = 'CHANGED'");
    const { rows } = await getPool().query("select count(*)::int n from items where engagement_id=$1 and title = 'CHANGED'", [engagementId]);
    expect(rows[0].n).toBe(0);
  });
});

describe('item updates', () => {
  it('logs status changes with before/after and refreshes search text', async () => {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E' });
    const [item] = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId)).limit(1);
    const r = await updateItem(adminId, item.id, { status: 'IN_PROGRESS', notes: 'waiting for CISO ZEBRA' });
    expect(r.ok).toBe(true);
    const { rows } = await getPool().query("select diff from activity_log where action='item.status_changed'");
    expect(rows[0].diff.status).toEqual({ from: 'NOT_STARTED', to: 'IN_PROGRESS' });
    const [after] = await getDb().select().from(schema.items).where(eq(schema.items.id, item.id));
    expect(after.searchText).toContain('zebra');
  });

  it('rejects invalid status values and does not log no-op changes', async () => {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E' });
    const [item] = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId)).limit(1);
    expect((await updateItem(adminId, item.id, { status: 'DONE' })).ok).toBe(false);
    await updateItem(adminId, item.id, { status: 'NOT_STARTED' });
    const { rows } = await getPool().query("select count(*)::int n from activity_log where entity_type='item'");
    expect(rows[0].n).toBe(0);
  });

  it('bulk updates several items and logs each', async () => {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E' });
    const ids = (await getDb().select({ id: schema.items.id }).from(schema.items).where(eq(schema.items.engagementId, engagementId)).limit(5)).map((r) => r.id);
    expect(await bulkUpdateItems(adminId, ids, { status: 'IN_PROGRESS', priority: 'HIGH' })).toBe(5);
    const { rows } = await getPool().query("select count(*)::int n from activity_log where action='item.status_changed'");
    expect(rows[0].n).toBe(5);
  });
});

describe('documents and evidence', () => {
  async function firstItem() {
    const { engagementId } = await createEngagement({ clientId, frameworkId, name: 'E' });
    const items = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId));
    return { engagementId, items };
  }

  it('creates version 1, then version 2 on re-upload', async () => {
    const { engagementId, items } = await firstItem();
    const a = await uploadEvidence({ actorId: adminId, clientId, engagementId, itemId: items[0].id, fileName: 'policy.pdf', data: pdf('v1') });
    expect(a.ok && a.versionNo).toBe(1);
    if (!a.ok) return;
    const b = await uploadEvidence({ actorId: adminId, clientId, engagementId, documentId: a.documentId, fileName: 'policy.pdf', data: pdf('v2') });
    expect(b.ok && b.versionNo).toBe(2);
    const { rows } = await getPool().query('select version_no, storage_key from document_versions order by version_no');
    expect(rows.map((r) => r.version_no)).toEqual([1, 2]);
    expect(rows[1].storage_key).toContain(`/docs/${a.documentId}/v2/`);
  });

  it('rejects a disguised executable and stores nothing', async () => {
    const { engagementId } = await firstItem();
    const r = await uploadEvidence({ actorId: adminId, clientId, engagementId, fileName: 'policy.pdf', data: Buffer.from([0x4d, 0x5a, 0, 0]) });
    expect(r.ok).toBe(false);
    expect((await getPool().query('select count(*)::int n from documents')).rows[0].n).toBe(0);
  });

  it('links one document to several items', async () => {
    const { engagementId, items } = await firstItem();
    const a = await uploadEvidence({ actorId: adminId, clientId, engagementId, itemId: items[0].id, fileName: 'shared.pdf', data: pdf('x') });
    expect(a.ok).toBe(true);
    // same bytes for a different item: linked, not stored twice
    const b = await uploadEvidence({ actorId: adminId, clientId, engagementId, itemId: items[1].id, fileName: 'shared-copy.pdf', data: pdf('x') });
    expect(b.ok).toBe(false);
    expect((await getPool().query('select count(*)::int n from item_evidence')).rows[0].n).toBe(2);
    expect((await getPool().query('select count(*)::int n from documents')).rows[0].n).toBe(1);
  });

  it('keeps documents scoped to the owning client', async () => {
    const other = await createClient(adminId, { name: 'Other Co', shortCode: 'OTH' });
    if (!other.ok) throw new Error();
    const { engagementId } = await firstItem();
    const a = await uploadEvidence({ actorId: adminId, clientId, engagementId, fileName: 'a.pdf', data: pdf('1') });
    if (!a.ok) throw new Error();
    const cross = await uploadEvidence({ actorId: adminId, clientId: other.id, documentId: a.documentId, fileName: 'a.pdf', data: pdf('2') });
    expect(cross.ok).toBe(false);
  });
});

describe('tasks', () => {
  it('creates, completes and timestamps tasks', async () => {
    const r = await createTask(adminId, { clientId, title: 'Chase CISO for risk register', assigneeAdminId: adminId, priority: 'HIGH', dueDate: '2026-12-10' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    await setTaskStatus(adminId, r.id, 'DONE');
    const [t] = await getDb().select().from(schema.tasks);
    expect(t.status).toBe('DONE');
    expect(t.completedAt).not.toBeNull();
  });
  it('rejects empty titles', async () => {
    expect((await createTask(adminId, { clientId, title: '  ' })).ok).toBe(false);
  });
});
