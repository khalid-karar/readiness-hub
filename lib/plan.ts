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
