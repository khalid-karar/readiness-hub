// Engagement plan: track, confirmed ISO running period, a vendor per service, and the computed timeline.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { VENDOR_SERVICES, type Track, type VendorService } from '@/lib/library/schema';
import { LIBRARIES, itemsByRef } from '@/lib/library';
import { baselineOf, buildForecast, buildPlan, type Baseline, type Forecast, type ItemState, type Plan } from '@/lib/plan';
import { updateItem } from '@/lib/services/items';


export const planSettingsInput = z.object({
  track: z.enum(['STANDARD', 'FAST']),
  isoOperatingDays: z.union([z.literal(''), z.coerce.number().int().min(0).max(365)]).transform((v) => (v === '' ? null : v)),
  isoConfirmation: z.string().trim().max(300).transform((v) => (v === '' ? null : v)),
  vendors: z.partialRecord(z.enum(VENDOR_SERVICES), z.string().trim()).default({}),
});

export type VendorOption = { vendorServiceId: string; vendorName: string; standardDays: number; fastDays: number };

async function engagementContext(engagementId: string) {
  const db = getDb();
  const [row] = await db.select({ e: schema.engagements, code: schema.frameworks.code })
    .from(schema.engagements).innerJoin(schema.frameworks, eq(schema.frameworks.id, schema.engagements.frameworkId))
    .where(eq(schema.engagements.id, engagementId));
  if (!row) throw new Error('Engagement not found');
  return { engagement: row.e, lib: LIBRARIES[row.code] ?? null };
}

export async function getPlanSettings(engagementId: string) {
  const db = getDb();
  const [p] = await db.select().from(schema.engagementPlans).where(eq(schema.engagementPlans.engagementId, engagementId));
  const chosen = await db.select().from(schema.engagementVendors).where(eq(schema.engagementVendors.engagementId, engagementId));
  return {
    track: (p?.track === 'FAST' ? 'FAST' : 'STANDARD') as Track,
    isoOperatingDays: p?.isoOperatingDays ?? null,
    isoConfirmation: p?.isoConfirmation ?? null,
    vendors: Object.fromEntries(chosen.map((c) => [c.service, c.vendorServiceId])) as Partial<Record<VendorService, string>>,
    baseline: (p?.baseline ?? null) as Baseline | null,
    baselineAt: p?.baselineAt ?? null,
  };
}

/** Active vendors offering each service. */
export async function vendorOptions(): Promise<Record<VendorService, VendorOption[]>> {
  const rows = await getDb().select({ s: schema.vendorServices, name: schema.vendors.name })
    .from(schema.vendorServices).innerJoin(schema.vendors, eq(schema.vendors.id, schema.vendorServices.vendorId))
    .where(and(eq(schema.vendorServices.isActive, true), eq(schema.vendors.isActive, true)))
    .orderBy(asc(schema.vendors.name));
  const out = Object.fromEntries(VENDOR_SERVICES.map((s) => [s, [] as VendorOption[]])) as Record<VendorService, VendorOption[]>;
  for (const r of rows) {
    const svc = r.s.service as VendorService;
    if (out[svc]) out[svc].push({ vendorServiceId: r.s.id, vendorName: r.name, standardDays: r.s.standardDays, fastDays: r.s.fastDays });
  }
  return out;
}

export async function savePlanSettings(actorId: string, engagementId: string, raw: Record<string, unknown>, ip: string | null): Promise<{ ok: boolean; error?: string }> {
  const p = planSettingsInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Invalid input' };
  const { engagement } = await engagementContext(engagementId);
  const db = getDb();
  const before = await getPlanSettings(engagementId);
  const picked = Object.entries(p.data.vendors).filter(([, v]) => v !== '') as [VendorService, string][];
  if (picked.length) {
    const valid = await db.select({ id: schema.vendorServices.id, service: schema.vendorServices.service }).from(schema.vendorServices)
      .where(inArray(schema.vendorServices.id, picked.map(([, v]) => v)));
    const ok = new Map(valid.map((v) => [v.id, v.service]));
    for (const [svc, id] of picked) if (ok.get(id) !== svc) return { ok: false, error: 'A chosen vendor does not offer that service.' };
  }
  await db.transaction(async (tx) => {
    const values = { engagementId, track: p.data.track, isoOperatingDays: p.data.isoOperatingDays, isoConfirmation: p.data.isoConfirmation, updatedAt: new Date() };
    await tx.insert(schema.engagementPlans).values(values).onConflictDoUpdate({ target: schema.engagementPlans.engagementId, set: values });
    await tx.delete(schema.engagementVendors).where(eq(schema.engagementVendors.engagementId, engagementId));
    if (picked.length) await tx.insert(schema.engagementVendors).values(picked.map(([service, vendorServiceId]) => ({ engagementId, service, vendorServiceId })));
    await audit({
      actorId, clientId: engagement.clientId, entityType: 'engagement', entityId: engagementId, action: 'engagement.plan_updated', ip,
      diff: { track: { from: before.track, to: p.data.track }, isoOperatingDays: { from: before.isoOperatingDays, to: p.data.isoOperatingDays }, vendors: { from: before.vendors, to: Object.fromEntries(picked) } },
    }, tx);
  });
  return { ok: true };
}

export type EngagementPlan = { available: false } | {
  available: true; plan: Plan; settings: Awaited<ReturnType<typeof getPlanSettings>>; options: Record<VendorService, VendorOption[]>;
  start: Date; startAssumed: boolean; items: Map<string, { id: string; status: string; dueDate: Date | null }>;
  forecast: Forecast;
};

export async function getEngagementPlan(engagementId: string): Promise<EngagementPlan> {
  const { engagement, lib } = await engagementContext(engagementId);
  if (!lib) return { available: false };
  const [settings, options, items] = await Promise.all([getPlanSettings(engagementId), vendorOptions(), itemsByRef(engagementId)]);
  const vendorDays: Partial<Record<VendorService, { days: number; vendorName: string }>> = {};
  for (const svc of VENDOR_SERVICES) {
    const o = options[svc].find((x) => x.vendorServiceId === settings.vendors[svc]);
    if (o) vendorDays[svc] = { days: settings.track === 'FAST' ? o.fastDays : o.standardDays, vendorName: o.vendorName };
  }
  const start = engagement.startDate ?? new Date();
  const input = { entries: lib.entries, track: settings.track, start, isoOperatingDays: settings.isoOperatingDays, vendorDays };
  const plan = buildPlan(input);
  const states = new Map<string, ItemState>([...items].map(([ref, i]) => [ref, { status: i.status, approvedAt: i.approvedAt }]));
  const forecast = buildForecast(input, plan, states, new Date(), settings.baseline);
  return { available: true, plan, settings, options, start, startAssumed: !engagement.startDate, items, forecast };
}

/** Sets each open item's due date to its planned finish. Approved and not-applicable items are left alone. */
export async function applyPlanDueDates(actorId: string, engagementId: string, ip: string | null): Promise<{ ok: boolean; updated: number; error?: string }> {
  const ep = await getEngagementPlan(engagementId);
  if (!ep.available) return { ok: false, updated: 0, error: 'No requirements library for this framework yet.' };
  let updated = 0;
  for (const p of ep.plan.entries) {
    const item = ep.items.get(p.ref);
    if (!item || item.status === 'APPROVED' || item.status === 'NOT_APPLICABLE') continue;
    if (item.dueDate && item.dueDate.getTime() === p.end.getTime()) continue;
    const r = await updateItem(actorId, item.id, { dueDate: p.end.toISOString() }, ip);
    if (r.ok) updated++;
  }
  return { ok: true, updated };
}

/** Locks the current plan as the baseline that slip is measured against. Re-baselining needs a reason (audited). */
export async function lockBaseline(actorId: string, engagementId: string, reason: string, ip: string | null): Promise<{ ok: boolean; error?: string }> {
  const ep = await getEngagementPlan(engagementId);
  if (!ep.available) return { ok: false, error: 'No requirements library for this framework yet.' };
  const r = z.string().trim().max(300).parse(reason ?? '');
  if (ep.settings.baseline && r.length < 5) return { ok: false, error: 'Give a reason for re-baselining (for example, client-approved scope change).' };
  const { engagement } = await engagementContext(engagementId);
  const baseline = baselineOf(ep.plan);
  const db = getDb();
  const now = new Date();
  await db.insert(schema.engagementPlans).values({ engagementId, track: ep.settings.track, isoOperatingDays: ep.settings.isoOperatingDays, isoConfirmation: ep.settings.isoConfirmation, baseline, baselineAt: now, baselineById: actorId, updatedAt: now })
    .onConflictDoUpdate({ target: schema.engagementPlans.engagementId, set: { baseline, baselineAt: now, baselineById: actorId, updatedAt: now } });
  await audit({ actorId, clientId: engagement.clientId, entityType: 'engagement', entityId: engagementId, action: ep.settings.baseline ? 'engagement.rebaselined' : 'engagement.baseline_locked', ip,
    diff: { finish: { from: ep.settings.baseline?.finish ?? null, to: baseline.finish }, reason: r || null } });
  return { ok: true };
}

/** Engagements behind their baseline, for the Overview and the daily digest. */
export async function slippingEngagements(minDays = 1) {
  const rows = await getDb().select({ id: schema.engagements.id, name: schema.engagements.name, slug: schema.clients.slug, code: schema.clients.shortCode })
    .from(schema.engagementPlans)
    .innerJoin(schema.engagements, eq(schema.engagements.id, schema.engagementPlans.engagementId))
    .innerJoin(schema.clients, eq(schema.clients.id, schema.engagements.clientId))
    .where(and(inArray(schema.engagements.status, ['PLANNING', 'ACTIVE', 'AUDIT_SCHEDULED']), sql`${schema.engagementPlans.baseline} is not null`));
  const out: { clientCode: string; engagement: string; slipDays: number; finish: Date; late: number; href: string }[] = [];
  for (const r of rows) {
    const ep = await getEngagementPlan(r.id);
    if (ep.available && ep.forecast.slipDays >= minDays) out.push({ clientCode: r.code, engagement: r.name, slipDays: ep.forecast.slipDays, finish: ep.forecast.finish, late: ep.forecast.late.length, href: `/c/${r.slug}/e/${r.id}?tab=plan` });
  }
  return out.sort((a, b) => b.slipDays - a.slipDays);
}

/** Forecast finish and slip for each open engagement, keyed by engagement id (for the Home table). */
export async function scheduleSummaries(): Promise<Map<string, { finish: Date; slipDays: number; baselined: boolean }>> {
  const rows = await getDb().select({ id: schema.engagements.id }).from(schema.engagements)
    .where(inArray(schema.engagements.status, ['PLANNING', 'ACTIVE', 'AUDIT_SCHEDULED']));
  const out = new Map<string, { finish: Date; slipDays: number; baselined: boolean }>();
  for (const r of rows) {
    const ep = await getEngagementPlan(r.id);
    if (ep.available) out.set(r.id, { finish: ep.forecast.finish, slipDays: ep.forecast.slipDays, baselined: !!ep.settings.baseline });
  }
  return out;
}
