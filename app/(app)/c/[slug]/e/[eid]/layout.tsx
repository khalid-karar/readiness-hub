import type { ReactNode } from 'react';
import Link from 'next/link';
import { requireAdmin } from '@/lib/session';
import { getClientBySlug, getEngagementFor, listEngagements } from '@/lib/queries';
import { getPool } from '@/lib/db';
import { bucketFromCounts, daysUntil } from '@/lib/readiness';
import { recordView } from '@/lib/services/clients';
import { fmtDate } from '@/lib/ui';
import EngagementTabs from '@/components/EngagementTabs';
import { Suspense } from 'react';

export default async function EngagementLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string; eid: string }> }) {
  const admin = await requireAdmin();
  const { slug, eid } = await params;
  const client = await getClientBySlug(slug);
  const eng = await getEngagementFor(client.id, eid);
  const [{ rows }, engs] = await Promise.all([
    getPool().query(
      `select count(*) filter (where status='NOT_STARTED') ns, count(*) filter (where status='IN_PROGRESS') ip,
              count(*) filter (where status='READY_FOR_REVIEW') rr, count(*) filter (where status='APPROVED') ap,
              count(*) filter (where status='NOT_APPLICABLE') na,
              count(*) filter (where due_date < now() and status not in ('APPROVED','NOT_APPLICABLE')) overdue,
              (select title from items where engagement_id = $1 and due_date >= now() and status not in ('APPROVED','NOT_APPLICABLE') order by due_date limit 1) next_title,
              (select due_date from items where engagement_id = $1 and due_date >= now() and status not in ('APPROVED','NOT_APPLICABLE') order by due_date limit 1) next_due,
              (select id from items where engagement_id = $1 and due_date >= now() and status not in ('APPROVED','NOT_APPLICABLE') order by due_date limit 1) next_id
       from items where engagement_id = $1`, [eid]),
    listEngagements(client.id),
  ]);
  const r = rows[0];
  const b = bucketFromCounts({ NOT_STARTED: +r.ns, IN_PROGRESS: +r.ip, READY_FOR_REVIEW: +r.rr, APPROVED: +r.ap, NOT_APPLICABLE: +r.na });
  const base = `/c/${slug}/e/${eid}`;
  await recordView(admin.id, { entityType: 'Engagement', entityId: eid, label: `${client.shortCode} · ${eng.name}`, href: base });
  const dT = daysUntil(eng.targetDate);
  const dA = daysUntil(eng.auditDate);
  const stat = (k: string, v: string, tone = '') => <div className="px-3"><div className="text-[11px] uppercase tracking-wide text-slate-400">{k}</div><div className={`text-base font-semibold tabular-nums ${tone}`}>{v}</div></div>;
  return (
    <div className="-m-4">
      <div className="sticky top-[49px] z-20 border-b border-slate-200 bg-white px-4 pt-2 print:hidden">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 pb-2">
          <Link href={`/c/${slug}`} className="flex items-center gap-2 pr-3 text-base font-semibold text-navy hover:underline">
            <span className="rounded bg-navy px-1.5 py-0.5 text-xs text-white">{client.shortCode}</span><span dir="auto">{client.name}</span>
          </Link>
          <details className="relative">
            <summary className="cursor-pointer list-none rounded border border-slate-300 px-2 py-0.5 text-sm">{eng.name} ▾</summary>
            <div className="absolute z-30 mt-1 min-w-56 rounded-md border border-slate-200 bg-white p-1 shadow-lg">
              {engs.map(({ e }) => <Link key={e.id} href={`/c/${slug}/e/${e.id}`} className={`block rounded px-2 py-1 text-sm hover:bg-slate-100 ${e.id === eid ? 'font-semibold' : ''}`}>{e.name}</Link>)}
            </div>
          </details>
          <div className="ml-2 flex divide-x divide-slate-200">
            {stat('Readiness', `${b.readiness}%`, 'text-navy')}
            {stat('Approved', `${b.approvedPct}%`, 'text-green-700')}
            {stat('To target', dT === null ? '—' : dT < 0 ? `${-dT}d late` : `${dT}d`, dT !== null && dT < 0 ? 'text-red-700' : '')}
            {stat('To audit', dA === null ? '—' : dA < 0 ? 'passed' : `${dA}d`)}
            {stat('Overdue', String(r.overdue), +r.overdue ? 'text-red-700' : 'text-slate-400')}
            <div className="min-w-0 max-w-xs px-3"><div className="text-[11px] uppercase tracking-wide text-slate-400">Next due</div>
              {r.next_id ? <Link className="block truncate text-sm hover:underline" dir="auto" href={`${base}?tab=tracker&item=${r.next_id}`}>{fmtDate(r.next_due)} · {r.next_title}</Link> : <div className="text-sm text-slate-400">None scheduled</div>}</div>
          </div>
        </div>
        <Suspense fallback={<div className="h-8" />}><EngagementTabs base={base} engagementId={eid} /></Suspense>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}
