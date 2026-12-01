import type { ReactNode } from 'react';
import type { ItemStatus } from '@/lib/db/schema';
import { STATUS_CLASS, STATUS_LABEL } from '@/lib/ui';

export const btn = 'inline-flex items-center justify-center rounded-md bg-navy px-3 py-1.5 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-50';
export const btnGhost = 'inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50';
export const input = 'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy';
export const label = 'mb-1 block text-xs font-medium text-slate-600';

export function Card({ title, children, action, className = '' }: { title?: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white ${className}`}>
      {title && (
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-navy">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function StatusBadge({ status }: { status: ItemStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function Tile({ label: l, value, sub, tone = 'default', href }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad'; href?: string }) {
  const color = { default: 'text-navy', good: 'text-green-700', warn: 'text-amber-700', bad: 'text-red-700' }[tone];
  const body = (
    <div className="rounded-lg border border-slate-200 bg-white p-3 hover:border-gold">
      <div className="text-xs text-slate-500">{l}</div>
      <div className={`mt-0.5 text-2xl font-semibold ${color}`}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
  return href ? <a href={href}>{body}</a> : body;
}

export function Progress({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-slate-100 ${className}`}>
      <div className="h-full bg-gold" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-slate-500">{children}</p>;
}

export function Flash({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">{message}</p>;
}
