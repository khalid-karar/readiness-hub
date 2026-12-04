import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { createAdmin } from '@/lib/admins';
import { createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { createVendor, listVendors, setVendorServiceActive, upsertVendorService } from '@/lib/services/vendors';
import { applyPlanDueDates, getEngagementPlan, lockBaseline, savePlanSettings, slippingEngagements } from '@/lib/services/engagement-plan';
import { resetDb, seedKsia } from '../helpers/db';

let adminId: string; let engagementId: string;

beforeEach(async () => {
  await resetDb();
  const frameworkId = await seedKsia();
  await createAdmin(null, 'a@example.com', 'A');
  adminId = (await getDb().select().from(schema.admins))[0]!.id;
  const c = await createClient(adminId, { name: 'VIP Co', shortCode: 'VIP' });
  if (!c.ok) throw new Error(c.error);
  ({ engagementId } = await createEngagement({ clientId: c.id, frameworkId, name: 'Level 3', actorId: adminId }));
  await getDb().update(schema.engagements).set({ startDate: new Date('2027-01-03T00:00:00Z') }).where(eq(schema.engagements.id, engagementId));
});

describe('vendors and engagement plan', () => {
  it('validates vendor services and keeps one row per vendor and service', async () => {
    expect((await createVendor(adminId, { name: 'CB One', contactName: '', email: 'bad', phone: '', notes: '' }, null)).ok).toBe(false);
    expect((await createVendor(adminId, { name: 'CB One', contactName: '', email: '', phone: '', notes: '' }, null)).ok).toBe(true);
    const vendorId = (await listVendors())[0]!.id;
    expect((await upsertVendorService(adminId, { vendorId, service: 'ISO27001_CB', standardDays: 60, fastDays: 90, notes: '' }, null)).ok).toBe(false);
    expect((await upsertVendorService(adminId, { vendorId, service: 'ISO27001_CB', standardDays: 60, fastDays: 25, notes: '' }, null)).ok).toBe(true);
    expect((await upsertVendorService(adminId, { vendorId, service: 'ISO27001_CB', standardDays: 50, fastDays: 20, notes: 'renegotiated' }, null)).ok).toBe(true);
    const svc = (await listVendors())[0]!.services;
    expect(svc).toHaveLength(1);
    expect(svc[0]!.standardDays).toBe(50);
  });

  it('recomputes the timeline from track, chosen vendor and the confirmed ISO period', async () => {
    const before = await getEngagementPlan(engagementId);
    if (!before.available) throw new Error('no plan');
    expect(before.plan.unassigned).toContain('ISO27001_CB');

    await createVendor(adminId, { name: 'Fast CB', contactName: '', email: '', phone: '', notes: '' }, null);
    const vendorId = (await listVendors())[0]!.id;
    await upsertVendorService(adminId, { vendorId, service: 'ISO27001_CB', standardDays: 40, fastDays: 10, notes: '' }, null);
    const vsId = (await listVendors())[0]!.services[0]!.id;

    expect((await savePlanSettings(adminId, engagementId, { track: 'FAST', isoOperatingDays: '30', isoConfirmation: 'CB email', vendors: { ISO27001_CB: vsId } }, null)).ok).toBe(true);
    const after = await getEngagementPlan(engagementId);
    if (!after.available) throw new Error('no plan');
    expect(after.plan.finishDay).toBeLessThan(before.plan.finishDay);
    const cb = after.plan.entries.find((p) => p.ref === 'CERT-01')!;
    expect(cb.vendorName).toBe('Fast CB');
    expect(after.plan.unassigned).not.toContain('ISO27001_CB');

    // A vendor that does not offer the service is rejected
    expect((await savePlanSettings(adminId, engagementId, { track: 'FAST', isoOperatingDays: '', isoConfirmation: '', vendors: { VAPT: vsId } }, null)).ok).toBe(false);

    // Deactivated service: falls back to the library default on the next plan
    await setVendorServiceActive(adminId, vsId, false, null);
    const fallback = await getEngagementPlan(engagementId);
    if (!fallback.available) throw new Error('no plan');
    expect(fallback.plan.unassigned).toContain('ISO27001_CB');
  });

  it('applies planned finish dates to open items and audits each change', async () => {
    const r = await applyPlanDueDates(adminId, engagementId, null);
    expect(r.ok).toBe(true);
    expect(r.updated).toBeGreaterThan(10);
    const cert1 = (await getDb().select().from(schema.items).where(eq(schema.items.engagementId, engagementId))).find((i) => i.kind === 'CERTIFICATE' && i.title.startsWith('ISO/IEC 27001'));
    expect(cert1?.dueDate).not.toBeNull();
    const again = await applyPlanDueDates(adminId, engagementId, null);
    expect(again.updated).toBe(0);
  });

  it('locks a baseline, requires a reason to re-baseline, and reports slip', async () => {
    // Started 60 days ago with nothing done: well behind.
    await getDb().update(schema.engagements).set({ startDate: new Date(Date.now() - 60 * 86_400_000) }).where(eq(schema.engagements.id, engagementId));
    expect((await lockBaseline(adminId, engagementId, '', null)).ok).toBe(true);
    expect((await lockBaseline(adminId, engagementId, '', null)).ok).toBe(false);
    expect((await lockBaseline(adminId, engagementId, 'Client-approved scope change', null)).ok).toBe(true);
    const ep = await getEngagementPlan(engagementId);
    if (!ep.available) throw new Error('no plan');
    expect(ep.forecast.slipDays).toBeGreaterThan(30);
    expect(ep.forecast.late.length).toBeGreaterThan(0);
    const slipping = await slippingEngagements();
    expect(slipping[0]?.clientCode).toBe('VIP');
    const { rows } = await (await import('@/lib/db')).getPool().query("select count(*)::int n from activity_log where action in ('engagement.baseline_locked','engagement.rebaselined')");
    expect(rows[0].n).toBe(2);
  });
});
