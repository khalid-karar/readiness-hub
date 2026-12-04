import type { ItemKind, ItemStatus, ItScope } from '@/lib/db/schema';

/** Weights for the weighted Readiness %. Single source of truth. */
export const STATUS_WEIGHTS: Record<Exclude<ItemStatus, 'NOT_APPLICABLE'>, number> = {
  APPROVED: 1,
  READY_FOR_REVIEW: 0.75,
  IN_PROGRESS: 0.4,
  NOT_STARTED: 0,
};

export type ReadinessItem = {
  status: ItemStatus;
  kind: ItemKind;
  itScope: ItScope;
  domainNumber: number | null;
  domainName: string | null;
  expiryDate?: Date | null;
};

export type Bucket = { applicable: number; readiness: number; approvedPct: number; counts: Record<ItemStatus, number> };
export type DomainBucket = Bucket & { number: number | null; name: string };

const emptyCounts = (): Record<ItemStatus, number> => ({
  NOT_STARTED: 0, IN_PROGRESS: 0, READY_FOR_REVIEW: 0, APPROVED: 0, NOT_APPLICABLE: 0,
});

/** Computes a bucket from per-status counts (used by SQL-aggregated views like the portfolio). */
export function bucketFromCounts(counts: Record<ItemStatus, number>): Bucket {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const applicable = total - counts.NOT_APPLICABLE;
  if (applicable === 0) return { applicable: 0, readiness: 0, approvedPct: 0, counts };
  let score = 0;
  for (const s of Object.keys(STATUS_WEIGHTS) as (keyof typeof STATUS_WEIGHTS)[]) score += counts[s] * STATUS_WEIGHTS[s];
  return {
    applicable,
    readiness: round1((score / applicable) * 100),
    approvedPct: round1((counts.APPROVED / applicable) * 100),
    counts,
  };
}

function bucket(items: ReadinessItem[]): Bucket {
  const counts = emptyCounts();
  for (const i of items) counts[i.status]++;
  return bucketFromCounts(counts);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export type CertificateHealth = { expired: number; expiring90: number; valid: number; noExpiry: number };

export function certificateHealth(items: ReadinessItem[], now: Date = new Date()): CertificateHealth {
  const h: CertificateHealth = { expired: 0, expiring90: 0, valid: 0, noExpiry: 0 };
  const soon = now.getTime() + 90 * 86_400_000;
  for (const i of items) {
    if (i.kind !== 'CERTIFICATE' || i.status === 'NOT_APPLICABLE') continue;
    if (!i.expiryDate) h.noExpiry++;
    else if (i.expiryDate.getTime() < now.getTime()) h.expired++;
    else if (i.expiryDate.getTime() <= soon) h.expiring90++;
    else h.valid++;
  }
  return h;
}

export type ReadinessReport = Bucket & {
  byDomain: DomainBucket[];
  byKind: Record<ItemKind, Bucket>;
  byScope: Record<ItScope, Bucket>;
  certificates: CertificateHealth;
};

export function computeReadiness(items: ReadinessItem[], now: Date = new Date()): ReadinessReport {
  const overall = bucket(items);
  const domainMap = new Map<string, ReadinessItem[]>();
  for (const i of items) {
    if (i.domainNumber == null) continue;
    const k = String(i.domainNumber);
    domainMap.set(k, [...(domainMap.get(k) ?? []), i]);
  }
  const byDomain: DomainBucket[] = [...domainMap.entries()]
    .map(([k, list]) => ({ number: Number(k), name: list[0].domainName ?? `Domain ${k}`, ...bucket(list) }))
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  const kinds: ItemKind[] = ['DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE'];
  const scopes: ItScope[] = ['IT', 'IT_OT', 'OT', 'SUPPORTING', 'NON_IT'];
  return {
    ...overall,
    byDomain,
    byKind: Object.fromEntries(kinds.map((k) => [k, bucket(items.filter((i) => i.kind === k))])) as Record<ItemKind, Bucket>,
    byScope: Object.fromEntries(scopes.map((s) => [s, bucket(items.filter((i) => i.itScope === s))])) as Record<ItScope, Bucket>,
    certificates: certificateHealth(items, now),
  };
}

export function daysUntil(date: Date | null | undefined, now: Date = new Date()): number | null {
  if (!date) return null;
  return Math.ceil((date.getTime() - now.getTime()) / 86_400_000);
}

/* ---------- Auditor view ---------- */

export type AuditorItem = { id: string; title: string; status: ItemStatus; kind: ItemKind; verdict: string | null };
export type AuditorRating = {
  score: number;                 // % of applicable items that would survive an auditor today
  label: 'Audit-ready' | 'Nearly ready' | 'Significant gaps' | 'Not ready';
  pass: number; partial: number; fail: number; unreviewed: number; applicable: number;
  majors: AuditorItem[];         // items an auditor would raise as major findings
};

/**
 * An item counts as audit-proof only when it is Approved by our second reviewer AND its latest AI review passed.
 * Major findings: any certificate not audit-proof, and any item whose latest AI verdict is FAIL.
 */
export function auditorRating(items: AuditorItem[]): AuditorRating {
  const app = items.filter((i) => i.status !== 'NOT_APPLICABLE');
  const count = (v: string) => app.filter((i) => i.verdict === v).length;
  const proof = app.filter((i) => i.status === 'APPROVED' && i.verdict === 'PASS').length;
  const score = app.length ? Math.round((proof / app.length) * 100) : 0;
  const majors = app.filter((i) => i.verdict === 'FAIL' || (i.kind === 'CERTIFICATE' && !(i.status === 'APPROVED' && i.verdict === 'PASS')));
  const label = score >= 95 && majors.length === 0 ? 'Audit-ready' : score >= 80 ? 'Nearly ready' : score >= 50 ? 'Significant gaps' : 'Not ready';
  return { score, label, pass: count('PASS'), partial: count('PARTIAL'), fail: count('FAIL'), unreviewed: app.filter((i) => !i.verdict || i.verdict === 'ERROR').length, applicable: app.length, majors };
}
