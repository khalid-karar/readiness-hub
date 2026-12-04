import { certPrereqs } from '@/lib/cert-prereqs';
import { getEngagementPlan } from '@/lib/services/engagement-plan';
import { latestVerdicts } from '@/lib/ai/review';
import { auditorRating } from '@/lib/readiness';
import Link from 'next/link';
import { and, asc, eq, gte } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import type { ItemStatus } from '@/lib/db/schema';
import { computeReadiness, daysUntil } from '@/lib/readiness';
import { Card, Empty, StatusBadge, Tile } from '@/components/ui';
import { DomainBars, StatusLegend, StackedStatus, Trend } from '@/components/Charts';
import { KIND_LABEL, fmtDate } from '@/lib/ui';

export default async function Overview({ slug, engagement }: { slug: string; engagement: typeof schema.engagements.$inferSelect }) {
  const db = getDb();
  const base = `/c/${slug}/e/${engagement.id}`;
  const t = (q: string) => `${base}?tab=tracker${q}`;
  const [items, snaps, tasks] = await Promise.all([
    db.select().from(schema.items).where(eq(schema.items.engagementId, engagement.id)).orderBy(asc(schema.items.sortOrder)),
    db.select().from(schema.readinessSnapshots).where(and(eq(schema.readinessSnapshots.engagementId, engagement.id), gte(schema.readinessSnapshots.date, new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)))).orderBy(asc(schema.readinessSnapshots.date)),
    db.select().from(schema.tasks).where(eq(schema.tasks.engagementId, engagement.id)),
  ]);
  const r = computeReadiness(items);
  const now = Date.now();
  const open = (i: (typeof items)[number]) => i.status !== 'APPROVED' && i.status !== 'NOT_APPLICABLE';
  const overdue = items.filter((i) => open(i) && i.dueDate && i.dueDate.getTime() < now).length;
  const dA = daysUntil(engagement.auditDate);
  const gaps = items
    .filter((i) => i.gapAction && (i.status === 'NOT_STARTED' || i.status === 'IN_PROGRESS'))
    .sort((a, b) => ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].indexOf(a.priority) - ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].indexOf(b.priority) || (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity))
    .slice(0, 10);
  const horizon = now + 14 * 86_400_000;
  const upcoming = [
    ...items.filter((i) => open(i) && i.dueDate && i.dueDate.getTime() <= horizon).map((i) => ({ k: 'Item', id: i.id, title: i.title, due: i.dueDate!, href: `${base}?tab=tracker&item=${i.id}` })),
    ...tasks.filter((x) => x.status !== 'DONE' && x.dueDate && x.dueDate.getTime() <= horizon).map((x) => ({ k: 'Task', id: x.id, title: x.title, due: x.dueDate!, href: `/c/${slug}/tasks?task=${x.id}` })),
  ].sort((a, b) => a.due.getTime() - b.due.getTime()).slice(0, 10);
  const certs = items.filter((i) => i.kind === 'CERTIFICATE');
  const domainRows = [...r.byDomain].filter((d) => d.applicable > 0).sort((a, b) => a.readiness - b.readiness).map((d) => ({
    key: String(d.number), label: `${d.number} – ${d.name}`, value: d.readiness, approved: d.approvedPct, applicable: d.applicable, href: t(`&domain=${d.number}`),
  }));
  const certTone = r.certificates.expired ? 'bad' : r.certificates.expiring90 ? 'warn' : 'default';

  const ep = await getEngagementPlan(engagement.id);
  const verdicts = await latestVerdicts(engagement.id);
  const ar = auditorRating(items.map((i) => ({ id: i.id, title: i.title, status: i.status, kind: i.kind, verdict: verdicts.get(i.id) ?? null })));
  const arTone = ar.label === 'Audit-ready' ? 'text-green-700' : ar.label === 'Nearly ready' ? 'text-amber-700' : 'text-red-700';
  const slip = ep.available && ep.settings.baseline ? ep.forecast.slipDays : null;
  return (
    <div className="space-y-4">
      {ep.available && (
        <Link href={`${base}?tab=plan`} className={`block rounded-md px-3 py-2 text-sm ring-1 ${slip !== null && slip > 0 ? 'bg-red-50 font-medium text-red-800 ring-red-200' : 'bg-white text-slate-700 ring-slate-200'}`}>
          {slip === null ? <>No baseline locked yet. Forecast finish {fmtDate(ep.forecast.finish)}. Open the Plan tab to choose vendors and lock the promised date.</>
            : slip > 0 ? <>Behind the promised date by {slip} day{slip === 1 ? '' : 's'}: forecast {fmtDate(ep.forecast.finish)}. {ep.forecast.late.length} step(s) past their date.</>
            : <>On track: forecast finish {fmtDate(ep.forecast.finish)}{slip < 0 ? `, ${-slip} days ahead of the promised date` : ', on the promised date'}.</>}
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tile label="Readiness" value={`${r.readiness}%`} sub="weighted" href={t('')} />
        <Tile label="Approved" value={`${r.approvedPct}%`} sub={`${r.counts.APPROVED} of ${r.applicable}`} tone="good" href={t('&status=APPROVED')} />
        <Tile label="Applicable items" value={r.applicable} sub={`${r.counts.NOT_APPLICABLE} not applicable`} href={t('')} />
        <Tile label="Overdue" value={overdue} tone={overdue ? 'bad' : 'default'} href={t('&overdue=1')} />
        <Tile label="Ready for review" value={r.counts.READY_FOR_REVIEW} sub="awaiting our sign-off" tone={r.counts.READY_FOR_REVIEW ? 'warn' : 'default'} href={t('&status=READY_FOR_REVIEW')} />
        <Tile label="Certificates ≤ 90 days" value={r.certificates.expiring90 + r.certificates.expired} sub={`${r.certificates.expired} expired`} tone={certTone} href={t('&kind=CERTIFICATE')} />
        <Tile label="Days to audit" value={dA === null ? '—' : dA < 0 ? 'passed' : dA} sub={fmtDate(engagement.auditDate)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Readiness by domain (weakest first)" className="xl:col-span-3"><DomainBars rows={domainRows} /></Card>
        <div className="space-y-4 xl:col-span-2">
          <Card title="Status by type">
            <div className="space-y-3">
              {(['DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE'] as const).map((k) => (
                <StackedStatus key={k} title={KIND_LABEL[k]} counts={r.byKind[k].counts} hrefFor={(s: ItemStatus) => t(`&kind=${k}&status=${s}`)} />
              ))}
              <StatusLegend />
            </div>
          </Card>
          <Card title="Readiness trend (90 days)"><Trend points={snaps.map((s) => ({ date: s.date, readiness: s.readiness, approved: s.approvedPct }))} /></Card>
        </div>
      </div>
      <Card title="Auditor view (approved by a second reviewer and passed AI review)">
        <div className="flex flex-wrap items-start gap-6">
          <div><div className={`text-3xl font-semibold ${arTone}`}>{ar.score}%</div><div className={`text-sm font-medium ${arTone}`}>{ar.label}</div><div className="text-xs text-slate-500">of {ar.applicable} applicable items are audit-proof</div></div>
          <div className="text-sm"><div>AI pass: <b>{ar.pass}</b></div><div>Partial: <b>{ar.partial}</b></div><div>Fail: <b className={ar.fail ? 'text-red-700' : ''}>{ar.fail}</b></div><div className="text-slate-500">Not reviewed: {ar.unreviewed}</div></div>
          <div className="min-w-[16rem] flex-1">
            <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Major findings an auditor would raise ({ar.majors.length})</div>
            {ar.majors.length === 0 ? <p className="text-sm text-green-700">None.</p> : <ul className="space-y-0.5 text-sm">{ar.majors.slice(0, 8).map((m) => <li key={m.id}><Link className="hover:underline" href={`${base}?tab=tracker&item=${m.id}`}>{m.title}</Link> <span className="text-xs text-slate-500">{m.verdict === 'FAIL' ? '· AI review failed' : '· certificate not yet audit-proof'}</span></li>)}{ar.majors.length > 8 && <li className="text-xs text-slate-500">and {ar.majors.length - 8} more</li>}</ul>}
          </div>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Top gaps">
          {gaps.length === 0 ? <Empty>No open gaps recorded. Add a “Gap / action” on an item to see it here.</Empty> : (
            <ul className="space-y-2 text-sm">{gaps.map((g) => (
              <li key={g.id}><Link href={`${base}?tab=tracker&item=${g.id}`} className="hover:underline" dir="auto"><span className="text-xs text-slate-400">{g.ref} · {g.priority.toLowerCase()} · </span>{g.title}</Link><p className="text-xs text-slate-500" dir="auto">{g.gapAction}</p></li>
            ))}</ul>
          )}
        </Card>
        <Card title="External certificates">
          {certs.length === 0 ? <Empty>No certificate items.</Empty> : (
            <ul className="space-y-1.5 text-sm">{certs.map((c) => {
              const d = daysUntil(c.expiryDate);
              const badge = c.status === 'NOT_APPLICABLE' ? null : d === null ? null : d < 0 ? <span className="rounded bg-red-100 px-1.5 text-xs text-red-700">Expired</span> : d <= 90 ? <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">{d}d left</span> : <span className="rounded bg-green-100 px-1.5 text-xs text-green-700">Valid</span>;
              const pq = c.status === 'NOT_APPLICABLE' || c.status === 'APPROVED' ? null : certPrereqs(c, items);
              const blocked = pq && pq.blockers > 0 ? <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600" title="Prerequisites not yet approved">Blocked by {pq.blockers}</span> : null;
              return <li key={c.id} className="flex items-center gap-2"><Link href={`${base}?tab=tracker&item=${c.id}`} className="min-w-0 flex-1 truncate hover:underline" title={c.title}>{c.title}</Link>{blocked}{badge}<StatusBadge status={c.status} /></li>;
            })}</ul>
          )}
        </Card>
        <Card title="Due in the next 14 days">
          {upcoming.length === 0 ? <Empty>Nothing due.</Empty> : (
            <ul className="space-y-1 text-sm">{upcoming.map((u) => <li key={u.k + u.id}><Link href={u.href} className="flex gap-2 hover:underline"><span className="w-20 shrink-0 text-xs text-slate-400">{fmtDate(u.due)}</span><span className="truncate" dir="auto">{u.title}</span><span className="ml-auto text-xs text-slate-400">{u.k}</span></Link></li>)}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}
