import { certPrereqs } from '@/lib/cert-prereqs';
import { getEngagementPlan } from '@/lib/services/engagement-plan';
import { latestVerdicts } from '@/lib/ai/review';
import { auditorRating } from '@/lib/readiness';
import Link from 'next/link';
import { and, asc, eq, gte } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import type { ItemStatus } from '@/lib/db/schema';
import { computeReadiness, daysUntil } from '@/lib/readiness';
import { Card, Empty, StatusBadge } from '@/components/ui';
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

  const ep = await getEngagementPlan(engagement.id);
  const verdicts = await latestVerdicts(engagement.id);
  const ar = auditorRating(items.map((i) => ({ id: i.id, title: i.title, status: i.status, kind: i.kind, verdict: verdicts.get(i.id) ?? null })));
  const arTone = ar.label === 'Audit-ready' ? 'text-green-700' : ar.label === 'Nearly ready' ? 'text-amber-700' : 'text-red-700';
  const slip = ep.available && ep.settings.baseline ? ep.forecast.slipDays : null;
  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-5 lg:grid-cols-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Audit-proof</div>
            <div className={`text-5xl font-semibold ${arTone}`}>{ar.score}%</div>
            <div className={`text-sm font-medium ${arTone}`}>{ar.label}</div>
            <p className="mt-1 text-xs text-slate-500">{ar.applicable - Math.round((ar.score / 100) * ar.applicable)} of {ar.applicable} applicable items still need approval and a passing AI review. <Link className="underline" href={t('')}>See what is left</Link></p>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Schedule</div>
            {ep.available ? (
              <Link href={`${base}?tab=plan`} className="block">
                <div className="text-2xl font-semibold text-navy">{fmtDate(ep.forecast.finish)}</div>
                <div className="text-xs text-slate-500">forecast finish{slip !== null ? ` · promised ${fmtDate(new Date(ep.settings.baseline!.finish))}` : ''}</div>
                <div className={`mt-1 text-sm font-medium ${slip !== null && slip > 0 ? 'text-red-700' : slip === null ? 'text-amber-700' : 'text-green-700'}`}>
                  {slip === null ? 'No baseline locked yet. Open the Plan tab to lock the promised date.' : slip > 0 ? `Behind by ${slip} day${slip === 1 ? '' : 's'}; ${ep.forecast.late.length} step(s) past their date` : slip < 0 ? `${-slip} days ahead of the promise` : 'On time'}
                </div>
              </Link>
            ) : <p className="text-sm text-slate-500">No plan for this framework yet.</p>}
            <div className="mt-2 text-xs text-slate-500">{dA === null ? 'No audit date set' : dA < 0 ? 'Audit date has passed' : `${dA} days to the external audit (${fmtDate(engagement.auditDate)})`}</div>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">What is blocking</div>
            <ul className="mt-1 space-y-1 text-sm">
              <li><Link className={`hover:underline ${overdue ? 'font-medium text-red-700' : 'text-slate-500'}`} href={t('&overdue=1')}>{overdue} overdue item{overdue === 1 ? '' : 's'}</Link></li>
              <li><Link className={`hover:underline ${r.counts.READY_FOR_REVIEW ? 'font-medium text-amber-700' : 'text-slate-500'}`} href={t('&status=READY_FOR_REVIEW')}>{r.counts.READY_FOR_REVIEW} waiting for a second approval</Link></li>
              <li><Link className={`hover:underline ${ar.fail ? 'font-medium text-red-700' : 'text-slate-500'}`} href={t('')}>{ar.fail} failed the AI review</Link></li>
              <li><Link className={`hover:underline ${r.certificates.expiring90 + r.certificates.expired ? 'font-medium text-amber-700' : 'text-slate-500'}`} href={t('&kind=CERTIFICATE')}>{r.certificates.expiring90 + r.certificates.expired} certificate(s) expired or expiring soon</Link></li>
            </ul>
          </div>
        </div>
        {ar.majors.length > 0 && (
          <details className="mt-4 border-t border-slate-100 pt-3 text-sm">
            <summary className="cursor-pointer text-slate-600">Findings an auditor would raise ({ar.majors.length})</summary>
            <ul className="mt-2 space-y-0.5">{ar.majors.slice(0, 12).map((m) => <li key={m.id}><Link className="hover:underline" href={`${base}?tab=tracker&item=${m.id}`}>{m.title}</Link> <span className="text-xs text-slate-500">{m.verdict === 'FAIL' ? '· AI review failed' : '· certificate not yet audit-proof'}</span></li>)}{ar.majors.length > 12 && <li className="text-xs text-slate-500">and {ar.majors.length - 12} more</li>}</ul>
          </details>
        )}
        <p className="mt-3 text-xs text-slate-500">Progress counts work done by status ({r.readiness}%, weighted) and {r.approvedPct}% is approved. Audit-proof is the strict number: approved by a second person and passed the AI review.</p>
      </Card>
      <details className="rounded-lg border border-slate-200 bg-white" aria-label="Breakdown">
        <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-navy">Breakdown by domain, type and trend</summary>
        <div className="grid gap-4 p-4 pt-0 xl:grid-cols-5">
          <Card title="Progress by domain (weakest first)" className="xl:col-span-3"><DomainBars rows={domainRows} /></Card>
          <div className="space-y-4 xl:col-span-2">
            <Card title="Status by type">
              <div className="space-y-3">
                {(['DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE'] as const).map((k) => (
                  <StackedStatus key={k} title={KIND_LABEL[k]} counts={r.byKind[k].counts} hrefFor={(st: ItemStatus) => t(`&kind=${k}&status=${st}`)} />
                ))}
                <StatusLegend />
              </div>
            </Card>
            <Card title="Progress trend (90 days)"><Trend points={snaps.map((x) => ({ date: x.date, readiness: x.readiness, approved: x.approvedPct }))} /></Card>
          </div>
        </div>
      </details>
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
