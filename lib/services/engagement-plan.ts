// Engagement plan: track, confirmed ISO running period, a vendor per service, and the computed timeline.
import { and, asc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { library, VENDOR_SERVICES, type Library, type Track, type VendorService } from '@/lib/library/schema';
import { buildPlan, type Plan } from '@/lib/plan';
import { updateItem } from '@/lib/services/items';
import ksiaL3 from '@/seed/library/ksia-l3-v2.json';

/** Libraries by framework code. Only frameworks with a reviewed library can be planned. */
const LIBRARIES: Record<string, Library> = { 'KSIA-L3-V2': library.parse(ksiaL3) };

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

/** Maps engagement items to library refs: DOC-nn / CERT-nn / TECH-nn by order within kind (same order as the source workbook). */
async function itemsByRef(engagementId: string) {
  const rows = await getDb().select({ id: schema.items.id, kind: schema.items.kind, status: schema.items.status, dueDate: schema.items.dueDate })
    .from(schema.items).where(eq(schema.items.engagementId, engagementId)).orderBy(asc(schema.items.sortOrder));
  const prefix = { DOCUMENT: 'DOC', CERTIFICATE: 'CERT', TECH_EVIDENCE: 'TECH' } as const;
  const n: Record<string, number> = {};
  const map = new Map<string, (typeof rows)[number]>();
  for (const r of rows) { const p = prefix[r.kind]; n[p] = (n[p] ?? 0) + 1; map.set(`${p}-${String(n[p]).padStart(2, '0')}`, r); }
  return map;
}

export type EngagementPlan = { available: false } | {
  available: true; plan: Plan; settings: Awaited<ReturnType<typeof getPlanSettings>>; options: Record<VendorService, VendorOption[]>;
  start: Date; startAssumed: boolean; items: Map<string, { id: string; status: string; dueDate: Date | null }>;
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
  const plan = buildPlan({ entries: lib.entries, track: settings.track, start, isoOperatingDays: settings.isoOperatingDays, vendorDays });
  return { available: true, plan, settings, options, start, startAssumed: !engagement.startDate, items };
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
