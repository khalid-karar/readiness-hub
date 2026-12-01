import { asc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { computeReadiness, daysUntil } from '@/lib/readiness';
import { KIND_LABEL, STATUS_LABEL, fmtDate } from '@/lib/ui';
import PrintButton from '@/components/PrintButton';

export default async function Report({ params }: { params: Promise<{ eid: string }> }) {
  await requireAdmin();
  const { eid } = await params;
  const db = getDb();
  const [row] = await db.select({ e: schema.engagements, c: schema.clients, f: schema.frameworks }).from(schema.engagements)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.engagements.clientId)).innerJoin(schema.frameworks, eq(schema.frameworks.id, schema.engagements.frameworkId))
    .where(eq(schema.engagements.id, eid));
  if (!row) notFound();
  const items = await db.select().from(schema.items).where(eq(schema.items.engagementId, eid)).orderBy(asc(schema.items.sortOrder));
  const r = computeReadiness(items);
  const gaps = items.filter((i) => i.status !== 'APPROVED' && i.status !== 'NOT_APPLICABLE').filter((i) => i.gapAction);
  const certs = items.filter((i) => i.kind === 'CERTIFICATE');
  const dA = daysUntil(row.e.auditDate);
  return (
    <article className="mx-auto max-w-4xl bg-white p-8 text-slate-900 print:p-0">
      <div className="mb-4 flex justify-end print:hidden"><PrintButton /></div>
      <header className="border-b-4 border-gold pb-4">
        <p className="text-sm uppercase tracking-widest text-gold">Certification readiness report</p>
        <h1 className="mt-1 text-3xl font-bold text-navy" dir="auto">{row.c.name}</h1>
        <p className="text-lg text-slate-700">{row.e.name} · {row.f.name}</p>
        <p className="text-sm text-slate-500">Prepared {fmtDate(new Date())}{row.e.targetDate ? ` · Target ${fmtDate(row.e.targetDate)}` : ''}{row.e.auditDate ? ` · Audit ${fmtDate(row.e.auditDate)}${dA !== null && dA >= 0 ? ` (${dA} days)` : ''}` : ''}</p>
      </header>
      <section className="mt-6 grid grid-cols-4 gap-3 text-center">
        {[['Readiness', `${r.readiness}%`], ['Approved', `${r.approvedPct}%`], ['Applicable items', String(r.applicable)], ['Ready for review', String(r.counts.READY_FOR_REVIEW)]].map(([k, v]) => (
          <div key={k} className="rounded border border-slate-200 p-3"><div className="text-xs text-slate-500">{k}</div><div className="text-2xl font-bold text-navy">{v}</div></div>
        ))}
      </section>
      <section className="mt-6">
        <h2 className="mb-2 text-lg font-semibold text-navy">Readiness by domain</h2>
        <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1">Domain</th><th className="w-40">Progress</th><th className="w-14 text-right">Ready</th><th className="w-16 text-right">Approved</th><th className="w-12 text-right">Items</th></tr></thead>
          <tbody>{r.byDomain.map((d) => (
            <tr key={d.number} className="border-b border-slate-100"><td className="py-1">{d.number} – {d.name}</td>
              <td><div className="h-2 rounded bg-slate-100"><div className="h-2 rounded bg-gold" style={{ width: `${d.readiness}%` }} /></div></td>
              <td className="text-right tabular-nums">{Math.round(d.readiness)}%</td><td className="text-right tabular-nums">{Math.round(d.approvedPct)}%</td><td className="text-right tabular-nums">{d.applicable}</td></tr>))}</tbody></table>
      </section>
      <section className="mt-6">
        <h2 className="mb-2 text-lg font-semibold text-navy">External certificates</h2>
        <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1">Certificate</th><th>Issuer</th><th>Status</th><th>Expiry</th></tr></thead>
          <tbody>{certs.map((c) => <tr key={c.id} className="border-b border-slate-100"><td className="py-1 pr-2">{c.title}</td><td className="pr-2 text-xs">{c.issuer}</td><td>{STATUS_LABEL[c.status]}</td><td>{fmtDate(c.expiryDate)}</td></tr>)}</tbody></table>
      </section>
      {gaps.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-semibold text-navy">Gaps and actions</h2>
          <ul className="space-y-1.5 text-sm">{gaps.map((g) => <li key={g.id}><strong>{g.ref}</strong> <span dir="auto">{g.title}</span> — <span dir="auto">{g.gapAction}</span></li>)}</ul>
        </section>
      )}
      <section className="report-break mt-6">
        <h2 className="mb-2 text-lg font-semibold text-navy">All requirements</h2>
        <table className="w-full text-xs"><thead><tr className="border-b text-left text-slate-500"><th className="py-1">Ref</th><th>Requirement</th><th>Type</th><th>Status</th><th>Owner</th><th>Due</th></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id} className="border-b border-slate-100 align-top"><td className="py-0.5 pr-2">{i.ref}</td><td className="pr-2" dir="auto">{i.title}</td><td className="pr-2">{KIND_LABEL[i.kind]}</td><td className="pr-2">{STATUS_LABEL[i.status]}</td><td className="pr-2" dir="auto">{i.ownerText}</td><td>{fmtDate(i.dueDate).replace('—', '')}</td></tr>)}</tbody></table>
      </section>
    </article>
  );
}
