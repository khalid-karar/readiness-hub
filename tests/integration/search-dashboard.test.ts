import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, getPool, schema } from '@/lib/db';
import { createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { updateItem } from '@/lib/services/items';
import { uploadEvidence } from '@/lib/services/documents';
import { createTask } from '@/lib/services/tasks';
import { search } from '@/lib/services/search';
import { getAlerts, getMyQueue, getPortfolio, loadReadinessItems, writeSnapshots } from '@/lib/services/dashboard';
import { computeReadiness } from '@/lib/readiness';
import { createAdmin } from '@/lib/admins';
import { resetDb, seedKsia } from '../helpers/db';

let adminId: string;
let acme: { id: string; eng: string };
let beta: { id: string; eng: string };

beforeAll(async () => {
  await resetDb();
  const fw = await seedKsia();
  await createAdmin(null, 'a@example.com', 'A');
  adminId = (await getDb().select().from(schema.admins))[0].id;
  const mk = async (name: string, code: string) => {
    const c = await createClient(adminId, { name, shortCode: code });
    if (!c.ok) throw new Error(c.error);
    const e = await createEngagement({ clientId: c.id, frameworkId: fw, name: 'KSIA L3 V2 – 2026', actorId: adminId });
    return { id: c.id, eng: e.engagementId };
  };
  acme = await mk('Acme Bank', 'ACME');
  beta = await mk('Beta Insurance', 'BETA');
  await uploadEvidence({ actorId: adminId, clientId: acme.id, engagementId: acme.eng, fileName: 'سياسة الأمن.pdf', title: 'سياسة الأمن السيبراني', data: Buffer.from('%PDF-1.7 x') });
  await createTask(adminId, { clientId: beta.id, title: 'Collect SIEM screenshots', assigneeAdminId: adminId, dueDate: '2020-01-01' });
});

describe('search', () => {
  it('finds a client by short code and by name', async () => {
    expect((await search('acme')).groups.client[0]?.clientCode).toBe('ACME');
    expect((await search('insurance')).groups.client[0]?.clientCode).toBe('BETA');
  });

  it('scopes to a client when the short code comes first', async () => {
    const r = await search('acme mfa');
    expect(r.scopedTo).toBe('ACME');
    expect(r.groups.item.length).toBeGreaterThan(0);
    expect(r.groups.item.every((i) => i.clientCode === 'ACME')).toBe(true);
  });

  it('matches requirement references', async () => {
    const r = await search('acme 7.1');
    expect(r.groups.item.some((i) => i.subtitle.startsWith('7.1'))).toBe(true);
  });

  it('matches Arabic regardless of letter variants', async () => {
    const r = await search('d: سياسه');
    expect(r.groups.document).toHaveLength(1);
    expect(r.groups.item).toHaveLength(0);
  });

  it('respects type prefixes and finds tasks', async () => {
    const r = await search('t: siem');
    expect(r.groups.task[0]?.clientCode).toBe('BETA');
    expect(r.groups.client).toHaveLength(0);
  });

  it('does not treat LIKE wildcards as patterns', async () => {
    // A bare wildcard must not match everything (only items that literally contain the character).
    const all = Object.values((await search('%')).groups).flat();
    expect(all.length).toBeLessThan(10);
    expect(Object.values((await search('acme _')).groups).flat()).toHaveLength(0);
    expect(Object.values((await search('zzz%')).groups).flat()).toHaveLength(0);
  });

  it('hides archived clients', async () => {
    await getPool().query("update clients set status='ARCHIVED' where short_code='BETA'");
    expect((await search('beta')).groups.client).toHaveLength(0);
    await getPool().query("update clients set status='ACTIVE' where short_code='BETA'");
  });
});

describe('dashboards', () => {
  it('portfolio reflects status changes and matches the item-level calculation', async () => {
    const items = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, acme.eng));
    for (const i of items.slice(0, 10)) await updateItem(adminId, i.id, { status: 'APPROVED' }, null, { enforceGates: false }); // dashboard math only; gates tested in gates.test.ts
    for (const i of items.slice(10, 20)) await updateItem(adminId, i.id, { status: 'IN_PROGRESS', dueDate: '2020-01-01' });
    const row = (await getPortfolio()).find((p) => p.clientCode === 'ACME')!;
    const direct = computeReadiness(await loadReadinessItems(acme.eng));
    expect(row.readiness).toBe(direct.readiness);
    expect(row.approvedPct).toBe(direct.approvedPct);
    expect(row.overdue).toBe(10);
    expect(row.applicable).toBe(111);
  });

  it('"my queue" groups overdue work', async () => {
    const [it] = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, beta.eng)).limit(1);
    await updateItem(adminId, it.id, { assigneeAdminId: adminId, status: 'READY_FOR_REVIEW' }, null, { enforceGates: false });
    const q = await getMyQueue(adminId);
    expect(q.overdue.some((x) => x.kind === 'task')).toBe(true);
    expect(q.review).toHaveLength(1);
  });

  it('alerts on expiring certificates', async () => {
    const [cert] = await getDb().select().from(schema.items).where(eq(schema.items.kind, 'CERTIFICATE')).limit(1);
    await updateItem(adminId, cert.id, { expiryDate: new Date(Date.now() + 20 * 86_400_000).toISOString() });
    expect((await getAlerts()).some((a) => a.text.includes('expires'))).toBe(true);
  });

  it('writes one snapshot per engagement per day and upserts on re-run', async () => {
    await writeSnapshots();
    await writeSnapshots();
    const { rows } = await getPool().query('select count(*)::int n from readiness_snapshots');
    expect(rows[0].n).toBe(2);
  });
});
