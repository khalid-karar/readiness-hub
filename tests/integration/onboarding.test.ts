import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { createAdmin } from '@/lib/admins';
import { createClient } from '@/lib/services/clients';
import { startEngagement, type WizardInput } from '@/lib/services/onboarding';
import { getPlanSettings } from '@/lib/services/engagement-plan';
import { resetDb, seedKsia } from '../helpers/db';

let adminId: string;
let frameworkId: string;
const base = (): WizardInput => ({
  clientMode: 'new', clientId: '', client: { name: 'Wizard Co', shortCode: 'wiz' }, frameworkId, engagementName: 'Level 3 – 2027',
  startDate: '2027-01-10', targetDate: '', auditDate: '', certificationBody: '', noOt: false, noDevelopment: false, track: 'FAST', isoOperatingDays: '', vendors: {},
});

beforeEach(async () => {
  await resetDb();
  frameworkId = await seedKsia();
  await createAdmin(null, 'a@example.com', 'A');
  adminId = (await getDb().select().from(schema.admins))[0].id;
});

describe('startEngagement wizard', () => {
  it('creates the client, engagement, items and plan settings in one step', async () => {
    const r = await startEngagement(adminId, { ...base(), noOt: true, isoOperatingDays: '30', certificationBody: 'BSI' }, null);
    if (!r.ok) throw new Error(r.error);
    const [e] = await getDb().select().from(schema.engagements).where(eq(schema.engagements.id, r.engagementId));
    expect(e.certificationBody).toBe('BSI');
    expect(e.startDate?.toISOString().slice(0, 10)).toBe('2027-01-09'); // 2027-01-10 00:00 Riyadh = previous day UTC
    const s = await getPlanSettings(r.engagementId);
    expect(s.track).toBe('FAST');
    expect(s.isoOperatingDays).toBe(30);
    const items = await getDb().select().from(schema.items).where(eq(schema.items.engagementId, r.engagementId));
    expect(items).toHaveLength(111);
    const ot = items.filter((i) => i.itScope === 'OT');
    expect(ot.length).toBeGreaterThan(0);
    expect(ot.every((i) => i.status === 'NOT_APPLICABLE')).toBe(true);
  });

  it('marks in-house development controls Not Applicable but keeps 16.8', async () => {
    const r = await startEngagement(adminId, { ...base(), noDevelopment: true }, null);
    if (!r.ok) throw new Error(r.error);
    const d16 = await getDb().select().from(schema.items).where(and(eq(schema.items.engagementId, r.engagementId), eq(schema.items.domainNumber, 16)));
    expect(d16.filter((i) => i.ref?.startsWith('16.1')).length).toBeGreaterThan(0);
    expect(d16.filter((i) => i.ref?.startsWith('16.1')).every((i) => i.status === 'NOT_APPLICABLE')).toBe(true);
    expect(d16.find((i) => i.ref === '16.8')?.status).toBe('NOT_STARTED');
  });

  it('rejects bad input without creating a client', async () => {
    const r = await startEngagement(adminId, { ...base(), targetDate: '2026-01-01' }, null);
    expect(r.ok).toBe(false);
    expect(await getDb().select().from(schema.clients)).toHaveLength(0);
    const dup = await startEngagement(adminId, base(), null);
    expect(dup.ok).toBe(true);
    const again = await startEngagement(adminId, base(), null);
    expect(again.ok).toBe(false);
  });

  it('uses an existing client', async () => {
    const c = await createClient(adminId, { name: 'Old Co', shortCode: 'OLD' });
    if (!c.ok) throw new Error(c.error);
    const r = await startEngagement(adminId, { ...base(), clientMode: 'existing', clientId: c.id }, null);
    expect(r.ok && r.slug).toBe(c.slug);
  });
});
