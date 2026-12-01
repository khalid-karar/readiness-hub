import Link from 'next/link';
import type { ItemStatus } from '@/lib/db/schema';
import { STATUS_BAR, STATUS_LABEL } from '@/lib/ui';

export function DomainBars({ rows }: { rows: { key: string; label: string; value: number; approved: number; applicable: number; href: string }[] }) {
  if (!rows.length) return <p className="text-sm text-slate-500">No domains.</p>;
  return (
    <ul className="space-y-1" aria-label="Readiness by domain, weakest first">
      {rows.map((r) => (
        <li key={r.key}>
          <Link href={r.href} className="group flex items-center gap-2 text-sm hover:bg-slate-50">
            <span className="w-56 shrink-0 truncate text-slate-700 group-hover:text-navy" title={r.label}>{r.label}</span>
            <span className="relative h-3 flex-1 overflow-hidden rounded bg-slate-100">
              <span className="absolute inset-y-0 left-0 bg-gold" style={{ width: `${r.value}%` }} />
              <span className="absolute inset-y-0 left-0 bg-green-600/80" style={{ width: `${r.approved}%` }} />
            </span>
            <span className="w-10 text-right tabular-nums text-slate-700">{Math.round(r.value)}%</span>
            <span className="w-8 text-right text-xs text-slate-400">{r.applicable}</span>
          </Link>
        </li>
      ))}
      <li className="flex gap-4 pt-1 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2 w-3 bg-gold" />Readiness</span><span><i className="mr-1 inline-block h-2 w-3 bg-green-600/80" />Approved</span><span>Right column: applicable items</span></li>
    </ul>
  );
}

const ORDER: ItemStatus[] = ['APPROVED', 'READY_FOR_REVIEW', 'IN_PROGRESS', 'NOT_STARTED', 'NOT_APPLICABLE'];

export function StackedStatus({ title, counts, hrefFor }: { title: string; counts: Record<ItemStatus, number>; hrefFor: (s: ItemStatus) => string }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm"><span className="font-medium text-slate-700">{title}</span><span className="text-xs text-slate-500">{total} items</span></div>
      <div className="flex h-4 overflow-hidden rounded bg-slate-100" role="img" aria-label={`${title}: ${ORDER.map((s) => `${counts[s]} ${STATUS_LABEL[s]}`).join(', ')}`}>
        {ORDER.map((s) => counts[s] > 0 && (
          <Link key={s} href={hrefFor(s)} title={`${STATUS_LABEL[s]}: ${counts[s]}`} className={`${STATUS_BAR[s]} block h-full hover:opacity-80`} style={{ width: `${(counts[s] / total) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}

export function StatusLegend() {
  return <div className="flex flex-wrap gap-3 text-xs text-slate-500">{ORDER.map((s) => <span key={s}><i className={`mr-1 inline-block h-2 w-3 rounded-sm ${STATUS_BAR[s]}`} />{STATUS_LABEL[s]}</span>)}</div>;
}

export function Trend({ points }: { points: { date: string; readiness: number; approved: number }[] }) {
  if (points.length < 2) return <p className="py-4 text-sm text-slate-500">The trend appears after two daily snapshots ({points.length} so far).</p>;
  const W = 520, H = 140, P = 24;
  const x = (i: number) => P + (i * (W - 2 * P)) / (points.length - 1);
  const y = (v: number) => H - P - (v / 100) * (H - 2 * P);
  const line = (key: 'readiness' | 'approved') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Readiness trend from ${points[0].date} to ${points.at(-1)!.date}`}>
      {[0, 50, 100].map((g) => <g key={g}><line x1={P} x2={W - P} y1={y(g)} y2={y(g)} stroke="#e2e8f0" /><text x={2} y={y(g) + 3} fontSize="9" fill="#94a3b8">{g}%</text></g>)}
      <path d={line('approved')} fill="none" stroke="#16a34a" strokeWidth="2" />
      <path d={line('readiness')} fill="none" stroke="#C9A227" strokeWidth="2" />
      <text x={P} y={H - 6} fontSize="9" fill="#94a3b8">{points[0].date}</text>
      <text x={W - P} y={H - 6} fontSize="9" fill="#94a3b8" textAnchor="end">{points.at(-1)!.date}</text>
    </svg>
  );
}
