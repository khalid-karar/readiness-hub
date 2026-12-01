import type { ItemStatus, ItemKind, ItScope, Priority } from '@/lib/db/schema';

export const STATUS_LABEL: Record<ItemStatus, string> = {
  NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', READY_FOR_REVIEW: 'Ready for review', APPROVED: 'Approved', NOT_APPLICABLE: 'Not applicable',
};
export const STATUS_CLASS: Record<ItemStatus, string> = {
  NOT_STARTED: 'bg-slate-100 text-slate-600 ring-slate-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 ring-blue-200',
  READY_FOR_REVIEW: 'bg-amber-50 text-amber-800 ring-amber-200',
  APPROVED: 'bg-green-50 text-green-700 ring-green-200',
  NOT_APPLICABLE: 'bg-slate-50 text-slate-400 ring-slate-200 line-through',
};
export const STATUS_BAR: Record<ItemStatus, string> = {
  NOT_STARTED: 'bg-slate-300', IN_PROGRESS: 'bg-blue-500', READY_FOR_REVIEW: 'bg-amber-400', APPROVED: 'bg-green-500', NOT_APPLICABLE: 'bg-slate-200',
};
export const KIND_LABEL: Record<ItemKind, string> = { DOCUMENT: 'Document', CERTIFICATE: 'Certificate', TECH_EVIDENCE: 'Tech evidence' };
export const SCOPE_LABEL: Record<ItScope, string> = { IT: 'IT', IT_OT: 'IT/OT', OT: 'OT', SUPPORTING: 'Supporting', NON_IT: 'Non-IT' };
export const PRIORITY_LABEL: Record<Priority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };

const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Riyadh' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' });
export const fmtDate = (d: Date | null | undefined) => (d ? fmt.format(d) : '—');
export const fmtDateTime = (d: Date | null | undefined) => (d ? fmtTime.format(d) : '—');
/** Value for <input type="date"> in Riyadh time. */
export const inputDate = (d: Date | null | undefined) => (d ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d) : '');

export function pct(n: number): string {
  return `${Math.round(n)}%`;
}

/** Builds a URL that keeps the current query string but changes some keys (null removes). */
export function withParams(base: string, current: Record<string, string | string[] | undefined>, changes: Record<string, string | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) if (typeof v === 'string' && v !== '') p.set(k, v);
  for (const [k, v] of Object.entries(changes)) { if (v === null || v === '') p.delete(k); else p.set(k, v); }
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
