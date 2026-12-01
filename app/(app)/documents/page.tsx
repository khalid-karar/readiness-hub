import { and, desc, eq, gte, ilike } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { DOC_STATUSES } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/session';
import { normalize } from '@/lib/normalize';
import { listFrameworks } from '@/lib/queries';
import { Card, btnGhost, input } from '@/components/ui';
import DocumentTable, { type DocRow } from '@/components/DocumentTable';

type SP = { q?: string; client?: string; status?: string; category?: string; framework?: string; since?: string };

export default async function AllDocuments({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const db = getDb();
  const conds = [];
  if (sp.client) conds.push(eq(schema.documents.clientId, sp.client));
  if (sp.status && (DOC_STATUSES as readonly string[]).includes(sp.status)) conds.push(eq(schema.documents.status, sp.status as (typeof DOC_STATUSES)[number]));
  if (sp.category) conds.push(eq(schema.documents.category, sp.category));
  if (sp.framework) conds.push(eq(schema.engagements.frameworkId, sp.framework));
  if (sp.since && /^\d{4}-\d{2}-\d{2}$/.test(sp.since)) conds.push(gte(schema.documents.updatedAt, new Date(sp.since)));
  for (const t of normalize(sp.q ?? '').split(' ').filter(Boolean)) conds.push(ilike(schema.documents.searchText, `%${t.replace(/[\\%_]/g, '\\$&')}%`));
  const [rows, clients, frameworks] = await Promise.all([
    db.select({ d: schema.documents, v: schema.documentVersions, c: schema.clients })
      .from(schema.documents)
      .innerJoin(schema.clients, eq(schema.clients.id, schema.documents.clientId))
      .leftJoin(schema.engagements, eq(schema.engagements.id, schema.documents.engagementId))
      .leftJoin(schema.documentVersions, eq(schema.documentVersions.id, schema.documents.currentVersionId))
      .where(and(...conds)).orderBy(desc(schema.documents.updatedAt)).limit(200),
    db.select({ id: schema.clients.id, name: schema.clients.name, code: schema.clients.shortCode }).from(schema.clients).orderBy(schema.clients.name),
    listFrameworks(),
  ]);
  const table: DocRow[] = rows.map(({ d, v, c }) => ({ id: d.id, title: d.title, category: d.category, status: d.status, updatedAt: d.updatedAt, slug: c.slug, clientName: c.name, clientCode: c.shortCode, fileName: v?.fileName ?? null, sizeBytes: v?.sizeBytes ?? null, versionNo: v?.versionNo ?? null, versionId: v?.id ?? null }));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-navy">All documents</h1>
      <form method="get" className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search title, file name, tags" aria-label="Search documents" dir="auto" className={`${input} !w-64`} />
        <select name="client" defaultValue={sp.client ?? ''} aria-label="Client" className={`${input} !w-44`}><option value="">All clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select>
        <select name="framework" defaultValue={sp.framework ?? ''} aria-label="Framework" className={`${input} !w-44`}><option value="">All frameworks</option>{frameworks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        <select name="status" defaultValue={sp.status ?? ''} aria-label="Status" className={`${input} !w-36`}><option value="">Any status</option>{DOC_STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</option>)}</select>
        <input name="category" defaultValue={sp.category} placeholder="Category" aria-label="Category" className={`${input} !w-32`} />
        <input type="date" name="since" defaultValue={sp.since} aria-label="Updated since" className={`${input} !w-40`} />
        <button className={btnGhost}>Filter</button>
      </form>
      <Card><DocumentTable rows={table} /></Card>
    </div>
  );
}
