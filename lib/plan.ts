// Engagement timeline: lays the requirements library on a calendar for one client.
// Pure functions (no DB) so the schedule math is testable. Calendar days, Asia/Riyadh display elsewhere.
import { timing, type LibraryEntry, type Track, type VendorService } from '@/lib/library/schema';

export type PlanInput = {
  entries: LibraryEntry[];
  track: Track;
  start: Date;
  /** Days the ISMS must run before the internal audit, once the certification body confirms it. */
  isoOperatingDays?: number | null;
  /** Chosen vendor turnaround per service (already resolved for the track). */
  vendorDays?: Partial<Record<VendorService, { days: number; vendorName: string }>>;
};

export type PlannedEntry = {
  ref: string; title: string; kind: LibraryEntry['kind']; performedBy: LibraryEntry['performedBy'];
  vendorService?: VendorService; vendorName?: string; vendorDefaulted: boolean;
  durationDays: number; startDay: number; endDay: number; start: Date; end: Date; critical: boolean;
};

export type Plan = { entries: PlannedEntry[]; finishDay: number; finish: Date; criticalPath: string[]; unassigned: VendorService[] };

const DAY = 86_400_000;
const ISO_OPERATING_REF = 'SUP-02';

export function buildPlan(input: PlanInput): Plan {
  const byRef = new Map(input.entries.map((e) => [e.ref, e]));
  const out = new Map<string, Omit<PlannedEntry, 'critical' | 'start' | 'end'> & { via: string | null }>();
  const unassigned = new Set<VendorService>();

  const visit = (ref: string, stack: Set<string>): number => {
    const done = out.get(ref);
    if (done) return done.endDay;
    const e = byRef.get(ref);
    if (!e) return 0; // dependency not written in the library yet: assume ready at start
    if (stack.has(ref)) throw new Error(`Dependency cycle at ${ref}`);
    stack.add(ref);
    let startDay = 0; let via: string | null = null;
    for (const d of e.dependsOn) { const end = visit(d, stack); if (end > startDay) { startDay = end; via = byRef.has(d) ? d : null; } }
    stack.delete(ref);

    const t = timing(e, input.track);
    if (ref === ISO_OPERATING_REF && input.isoOperatingDays != null) t.operatingDays = input.isoOperatingDays;
    let vendorName: string | undefined; let vendorDefaulted = false;
    if (e.performedBy === 'VENDOR' && e.vendorService) {
      const v = input.vendorDays?.[e.vendorService];
      if (v) { t.vendorDays = v.days; vendorName = v.vendorName; }
      else { vendorDefaulted = true; unassigned.add(e.vendorService); }
    }
    const durationDays = t.effortDays + t.waitDays + t.operatingDays + t.vendorDays;
    const rec = { ref, title: e.title, kind: e.kind, performedBy: e.performedBy, vendorService: e.vendorService, vendorName, vendorDefaulted, durationDays, startDay, endDay: startDay + durationDays, via };
    out.set(ref, rec);
    return rec.endDay;
  };
  for (const e of input.entries) visit(e.ref, new Set());

  const certs = [...out.values()].filter((p) => p.kind === 'CERTIFICATE');
  const last = (certs.length ? certs : [...out.values()]).reduce<(typeof certs)[number] | undefined>((a, b) => (!a || b.endDay > a.endDay ? b : a), undefined);
  const criticalPath: string[] = [];
  for (let cur = last; cur; cur = cur.via ? out.get(cur.via) : undefined) criticalPath.unshift(cur.ref);
  const crit = new Set(criticalPath);
  const at = (d: number) => new Date(input.start.getTime() + d * DAY);
  const entries = [...out.values()]
    .map((p) => { const { via, ...rest } = p; void via; return { ...rest, start: at(p.startDay), end: at(p.endDay), critical: crit.has(p.ref) }; })
    .sort((a, b) => a.startDay - b.startDay || a.endDay - b.endDay || a.ref.localeCompare(b.ref));
  const finishDay = last?.endDay ?? 0;
  return { entries, finishDay, finish: at(finishDay), criticalPath, unassigned: [...unassigned] };
}

/* ---------- Forecast and slip ---------- */

export type ItemState = { status: string; approvedAt?: Date | null };
export type Baseline = { finish: string; ends: Record<string, string> };
export type Forecast = {
  ends: Map<string, Date>;
  finish: Date;
  /** Calendar days the forecast finish is behind the baseline (or the plan if no baseline). Negative = ahead. */
  slipDays: number;
  slipByRef: Map<string, number>;
  late: string[]; // refs whose planned/baseline end is already past and are not done
};

/** Share of work left by status. Approved and not-applicable count as done. */
const REMAINING: Record<string, number> = { NOT_STARTED: 1, IN_PROGRESS: 0.5, READY_FOR_REVIEW: 0.1 };

/**
 * Forecast: done items end when they were approved (or as planned); open items cannot finish
 * before their prerequisites, nor before today plus the share of work left.
 */
export function buildForecast(input: PlanInput, plan: Plan, states: Map<string, ItemState>, today: Date, baseline?: Baseline | null): Forecast {
  const byRef = new Map(input.entries.map((e) => [e.ref, e]));
  const planned = new Map(plan.entries.map((p) => [p.ref, p]));
  const day = (d: Date) => Math.round((d.getTime() - input.start.getTime()) / DAY);
  const todayDay = Math.max(0, day(today));
  const memo = new Map<string, number>();
  const visit = (ref: string): number => {
    const hit = memo.get(ref); if (hit !== undefined) return hit;
    const e = byRef.get(ref); const p = planned.get(ref);
    if (!e || !p) return 0;
    const st = states.get(ref);
    let end: number;
    if (st && (st.status === 'APPROVED' || st.status === 'NOT_APPLICABLE')) {
      end = st.status === 'APPROVED' && st.approvedAt ? day(st.approvedAt) : Math.min(p.endDay, todayDay);
    } else {
      const earliest = Math.max(0, ...e.dependsOn.map(visit));
      const remaining = Math.ceil(p.durationDays * (REMAINING[st?.status ?? 'NOT_STARTED'] ?? 1));
      end = Math.max(earliest + p.durationDays, todayDay + remaining);
    }
    memo.set(ref, end); return end;
  };
  for (const e of input.entries) visit(e.ref);
  const at = (d: number) => new Date(input.start.getTime() + d * DAY);
  const certRefs = plan.entries.filter((p) => p.kind === 'CERTIFICATE').map((p) => p.ref);
  const finishDay = Math.max(0, ...(certRefs.length ? certRefs : [...memo.keys()]).map((r) => memo.get(r) ?? 0));
  const target = (ref: string) => (baseline?.ends[ref] ? day(new Date(baseline.ends[ref]!)) : planned.get(ref)?.endDay ?? 0);
  const slipByRef = new Map<string, number>();
  const late: string[] = [];
  for (const [ref, end] of memo) {
    slipByRef.set(ref, end - target(ref));
    const st = states.get(ref)?.status;
    if (st !== 'APPROVED' && st !== 'NOT_APPLICABLE' && target(ref) < todayDay) late.push(ref);
  }
  const targetFinish = baseline ? day(new Date(baseline.finish)) : plan.finishDay;
  return { ends: new Map([...memo].map(([r, d]) => [r, at(d)])), finish: at(finishDay), slipDays: finishDay - targetFinish, slipByRef, late };
}

export function baselineOf(plan: Plan): Baseline {
  return { finish: plan.finish.toISOString(), ends: Object.fromEntries(plan.entries.map((p) => [p.ref, p.end.toISOString()])) };
}
