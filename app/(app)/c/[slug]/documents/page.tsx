import Link from 'next/link';
import { and, desc, eq, ilike } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { DOC_STATUSES } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/session';
import { getClientBySlug } from '@/lib/queries';
import { normalize } from '@/lib/normalize';
import { Card, Empty, btn, btnGhost, input, label } from '@/components/ui';
import DropZone from '@/components/DropZone';
import DocumentTable, { type DocRow } from '@/components/DocumentTable';
import { fmtDate, fmtDateTime, formatBytes } from '@/lib/ui';
import { setDocumentStatusAction, updateDocumentAction } from '@/app/(app)/actions';

type SP = { q?: string; status?: string; category?: string; doc?: string };

export default async function ClientDocuments({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  await requireAdmin();
  const { slug } = await params;
  const sp = await searchParams;
  const client = await getClientBySlug(slug);
  const db = getDb();
  const conds = [eq(schema.documents.clientId, client.id)];
  if (sp.status && (DOC_STATUSES as readonly string[]).includes(sp.status)) conds.push(eq(schema.documents.status, sp.status as (typeof DOC_STATUSES)[number]));
  if (sp.category) conds.push(eq(schema.documents.category, sp.category));
  for (const t of normalize(sp.q ?? '').split(' ').filter(Boolean)) conds.push(ilike(schema.documents.searchText, `%${t.replace(/[\\%_]/g, '\\$&')}%`));
  const rows = await db
    .select({ d: schema.documents, v: schema.documentVersions })
    .from(schema.documents).leftJoin(schema.documentVersions, eq(schema.documentVersions.id, schema.documents.currentVersionId))
    .where(and(...conds)).orderBy(desc(schema.documents.updatedAt)).limit(300);
  const cats = [...new Set((await db.select({ c: schema.documents.category }).from(schema.documents).where(eq(schema.documents.clientId, client.id))).map((r) => r.c).filter(Boolean))] as string[];
  const table: DocRow[] = rows.map(({ d, v }) => ({ id: d.id, title: d.title, category: d.category, status: d.status, updatedAt: d.updatedAt, slug, fileName: v?.fileName ?? null, sizeBytes: v?.sizeBytes ?? null, versionNo: v?.versionNo ?? null, versionId: v?.id ?? null }));

  const sel = sp.doc ? rows.find((r) => r.d.id === sp.doc)?.d : undefined;
  const versions = sel ? await db.select().from(schema.documentVersions).where(eq(schema.documentVersions.documentId, sel.id)).orderBy(desc(schema.documentVersions.versionNo)) : [];
  const linked = sel
    ? await db.select({ id: schema.items.id, title: schema.items.title, ref: schema.items.ref, eid: schema.items.engagementId }).from(schema.itemEvidence)
        .innerJoin(schema.items, eq(schema.items.id, schema.itemEvidence.itemId)).where(eq(schema.itemEvidence.documentId, sel.id))
    : [];
  const cur = `/c/${slug}/documents${sel ? `?doc=${sel.id}` : ''}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><Link href={`/c/${slug}`} className="text-sm underline">← {client.name}</Link><h1 className="text-xl font-semibold text-navy">Documents</h1></div>
      <Card title="Upload"><DropZone clientId={client.id} label="Drop files here or click to upload (PDF, Office, images, CSV, ZIP up to 50 MB)" /></Card>
      <form method="get" className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search title, file name, tags" aria-label="Search documents" dir="auto" className={`${input} !w-72`} />
        <select name="status" defaultValue={sp.status ?? ''} aria-label="Status" className={`${input} !w-40`}><option value="">Any status</option>{DOC_STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</option>)}</select>
        <select name="category" defaultValue={sp.category ?? ''} aria-label="Category" className={`${input} !w-44`}><option value="">Any category</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <button className={btnGhost}>Filter</button>
      </form>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2"><DocumentTable rows={table} selected={sel?.id} /></Card>
        {sel ? (
          <Card title={<span dir="auto">{sel.title}</span>} action={<Link href={`/c/${slug}/documents`} className="text-xs underline">Close</Link>}>
            <form action={updateDocumentAction} className="space-y-2">
              <input type="hidden" name="documentId" value={sel.id} /><input type="hidden" name="returnTo" value={cur} />
              <div><label className={label} htmlFor="dt">Title</label><input id="dt" name="title" defaultValue={sel.title} dir="auto" className={input} /></div>
              <div><label className={label} htmlFor="dc">Category</label><input id="dc" name="category" defaultValue={sel.category ?? ''} placeholder="Policy, Procedure, Register, Screenshot…" className={input} /></div>
              <div><label className={label} htmlFor="dg">Tags (comma separated)</label><input id="dg" name="tags" defaultValue={sel.tags.join(', ')} dir="auto" className={input} /></div>
              <button className={btn}>Save</button>
            </form>
            <form action={setDocumentStatusAction} className="mt-3 flex items-center gap-2">
              <input type="hidden" name="documentId" value={sel.id} /><input type="hidden" name="returnTo" value={cur} />
              <select name="status" defaultValue={sel.status} aria-label="Document status" className={`${input} !w-44`}>{DOC_STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</option>)}</select><button className={btnGhost}>Set status</button>
            </form>
            <h3 className="mb-1 mt-4 text-sm font-semibold text-navy">Versions</h3>
            <ul className="space-y-1 text-sm">{versions.map((v) => <li key={v.id}><a className="underline" href={`/api/files/${v.id}`} target="_blank" rel="noreferrer">v{v.versionNo}</a> <span dir="auto">{v.fileName}</span> <span className="text-xs text-slate-400">{formatBytes(v.sizeBytes)} · {fmtDateTime(v.uploadedAt)}</span></li>)}</ul>
            <div className="mt-2"><DropZone clientId={client.id} documentId={sel.id} compact label="Upload a new version" /></div>
            <h3 className="mb-1 mt-4 text-sm font-semibold text-navy">Evidence for ({linked.length})</h3>
            {linked.length === 0 ? <Empty>Not linked to any requirement.</Empty> : <ul className="space-y-1 text-sm">{linked.map((l) => <li key={l.id}><Link className="hover:underline" dir="auto" href={`/c/${slug}/e/${l.eid}?tab=tracker&item=${l.id}`}>{l.ref} · {l.title}</Link></li>)}</ul>}
            <p className="mt-3 text-xs text-slate-400">Created {fmtDate(sel.createdAt)}</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
