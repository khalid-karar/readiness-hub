import Link from 'next/link';
import { requireAdmin } from '@/lib/session';
import { getAlerts, getAwaitingMyApproval, getMyQueue, getPortfolio, type QueueItem } from '@/lib/services/dashboard';
import { scheduleSummaries, slippingEngagements } from '@/lib/services/engagement-plan';
import { Card, Empty, Progress, btn } from '@/components/ui';
import { daysUntil } from '@/lib/readiness';
import { fmtDate } from '@/lib/ui';

function Queue({ title, list }: { title: string; list: QueueItem[] }) {
  if (!list.length) return null;
  return (
    <div className="mb-3">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title} ({list.length})</div>
      <ul className="space-y-1">
        {list.slice(0, 8).map((q) => (
          <li key={`${q.kind}-${q.id}`}>
            <Link href={q.href} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
              <span className="rounded bg-navy px-1.5 text-[10px] font-semibold text-white">{q.clientCode}</span>
              <span className="min-w-0 flex-1 truncate" dir="auto">{q.title}</span>
              <span className="shrink-0 text-xs text-slate-400">{q.kind === 'task' ? 'Task' : 'Item'} · {fmtDate(q.due)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function Home() {
  const admin = await requireAdmin();
  const [portfolio, queue, alerts, awaiting, slipping, schedule] = await Promise.all([getPortfolio(), getMyQueue(admin.id), getAlerts(), getAwaitingMyApproval(admin.id), slippingEngagements(), scheduleSummaries()]);
  const nothingToday = !queue.overdue.length && !awaiting.length && !slipping.length;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold text-navy">Today</h1>
        <Link href="/engagements/new" className={`${btn} ml-auto`}>Start a new engagement</Link>
      </div>
      <Card title="Needs your attention">
        {nothingToday ? <Empty>Nothing is overdue, waiting for you, or behind schedule. Open a client below, or check Tasks for your assigned work.</Empty> : (
          <>
            {slipping.length > 0 && (
              <div className="mb-3">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-red-700">Behind the promised date ({slipping.length})</div>
                <ul className="space-y-1">{slipping.map((x) => (
                  <li key={x.href}><Link href={x.href} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                    <span className="rounded bg-navy px-1.5 text-[10px] font-semibold text-white">{x.clientCode}</span>
                    <span className="min-w-0 flex-1 truncate">{x.engagement}</span>
                    <span className="shrink-0 text-xs font-medium text-red-700">{x.slipDays} day{x.slipDays === 1 ? '' : 's'} late · now {fmtDate(x.finish)}</span>
                  </Link></li>
                ))}</ul>
              </div>
            )}
            <Queue title="Waiting for your approval" list={awaiting} />
            <Queue title="Your overdue work" list={queue.overdue} />
          </>
        )}
      </Card>
      {alerts.length > 0 && (
        <Card title={`Alerts (${alerts.length})`}>
          <ul className="space-y-1">
            {alerts.slice(0, 10).map((a) => (
              <li key={a.text}><Link href={a.href} className={`block rounded px-2 py-1 text-sm hover:bg-slate-50 ${a.level === 'danger' ? 'text-red-700' : 'text-amber-800'}`}>{a.text}</Link></li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Clients and engagements">
        {portfolio.length === 0 ? <Empty>No active engagements yet. <Link className="underline" href="/engagements/new">Start a new engagement</Link> to add the first client.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-slate-500">
                <th className="py-1.5 pr-3">Client</th><th className="pr-3">Engagement</th><th className="w-40 pr-3">Progress</th><th className="pr-3">Approved</th>
                <th className="pr-3">Forecast finish</th><th className="pr-3">Target</th><th className="pr-3">Audit</th><th className="pr-3">Overdue</th><th className="pr-3">Certificates expiring soon</th><th>Last activity</th>
              </tr></thead>
              <tbody>
                {portfolio.map((p) => {
                  const toTarget = daysUntil(p.targetDate);
                  const sch = schedule.get(p.engagementId);
                  return (
                    <tr key={p.engagementId} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-1.5 pr-3"><Link href={`/c/${p.clientSlug}`} className="font-medium text-navy hover:underline"><span className="mr-1.5 rounded bg-navy px-1.5 text-[10px] text-white">{p.clientCode}</span>{p.clientName}</Link></td>
                      <td className="pr-3"><Link href={`/c/${p.clientSlug}/e/${p.engagementId}`} className="hover:underline">{p.engagementName}</Link></td>
                      <td className="pr-3"><div className="flex items-center gap-2"><Progress value={p.readiness} className="w-24" /><span className="w-10 text-right tabular-nums">{p.readiness}%</span></div></td>
                      <td className="pr-3 tabular-nums">{p.approvedPct}%</td>
                      <td className="pr-3">{sch ? <><span>{fmtDate(sch.finish)}</span>{sch.baselined ? <span className={`ml-1 text-xs font-medium ${sch.slipDays > 0 ? 'text-red-700' : 'text-green-700'}`}>{sch.slipDays > 0 ? `+${sch.slipDays}d` : sch.slipDays < 0 ? `${sch.slipDays}d` : 'on time'}</span> : <span className="ml-1 text-xs text-amber-700">no baseline</span>}</> : '—'}</td>
                      <td className={`pr-3 ${toTarget !== null && toTarget < 0 ? 'text-red-700' : ''}`}>{fmtDate(p.targetDate)}</td>
                      <td className="pr-3">{fmtDate(p.auditDate)}</td>
                      <td className={`pr-3 tabular-nums ${p.overdue ? 'font-semibold text-red-700' : 'text-slate-400'}`}>{p.overdue}</td>
                      <td className={`pr-3 tabular-nums ${p.expiringCerts ? 'font-semibold text-amber-700' : 'text-slate-400'}`}>{p.expiringCerts}</td>
                      <td className="text-slate-500">{fmtDate(p.lastActivity)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
