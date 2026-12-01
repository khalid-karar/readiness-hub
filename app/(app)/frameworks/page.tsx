import Link from 'next/link';
import { asc, eq, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { Card, Empty, btnGhost } from '@/components/ui';
import { KIND_LABEL } from '@/lib/ui';

export default async function Frameworks({ searchParams }: { searchParams: Promise<{ fw?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const db = getDb();
  const list = await db.select({ f: schema.frameworks, n: sql<number>`(select count(*)::int from requirement_templates r where r.framework_id = ${schema.frameworks.id})` }).from(schema.frameworks).orderBy(asc(schema.frameworks.name));
  const open = list.find((x) => x.f.id === sp.fw) ?? list[0];
  const reqs = open ? await db.select({ r: schema.requirementTemplates, d: schema.frameworkDomains.number, dn: schema.frameworkDomains.name }).from(schema.requirementTemplates)
    .leftJoin(schema.frameworkDomains, eq(schema.frameworkDomains.id, schema.requirementTemplates.domainId)).where(eq(schema.requirementTemplates.frameworkId, open.f.id)).orderBy(asc(schema.requirementTemplates.sortOrder)) : [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold text-navy">Frameworks</h1><Link href="/frameworks/import" className={btnGhost}>Import from Excel</Link></div>
      {list.length === 0 ? <Card><Empty>No frameworks yet. Import one from Excel.</Empty></Card> : (
        <div className="grid gap-4 lg:grid-cols-4">
          <Card title="Frameworks" className="lg:col-span-1">
            <ul className="space-y-1 text-sm">{list.map(({ f, n }) => <li key={f.id}><Link href={`/frameworks?fw=${f.id}`} className={`block rounded px-2 py-1 hover:bg-slate-100 ${open?.f.id === f.id ? 'bg-slate-100 font-semibold' : ''}`}>{f.name}<span className="ml-1 text-xs text-slate-400">{n} requirements · v{f.version}</span></Link></li>)}</ul>
          </Card>
          <Card title={open ? `${open.f.name} requirements` : ''} className="lg:col-span-3">
            <p className="mb-2 text-xs text-slate-500">Templates are copied into each client engagement when it starts. Editing a template never changes engagements already running.</p>
            <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1">Domain</th><th>Ref</th><th>Requirement</th><th>Type</th></tr></thead>
              <tbody>{reqs.map(({ r, d, dn }) => <tr key={r.id} className="border-b border-slate-50"><td className="py-1 pr-2 text-xs text-slate-500">{d ? `${d} – ${dn}` : ''}</td><td className="pr-2 text-xs">{r.ref}</td><td className="pr-2" dir="auto">{r.title}</td><td className="text-xs text-slate-500">{KIND_LABEL[r.kind]}</td></tr>)}</tbody></table>
          </Card>
        </div>
      )}
    </div>
  );
}
