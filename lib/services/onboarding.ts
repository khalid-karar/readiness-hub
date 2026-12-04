// New engagement wizard: client, dates, scope, track and vendors in one step.
import { and, eq, like } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { clientInput, createClient } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { savePlanSettings } from '@/lib/services/engagement-plan';
import { VENDOR_SERVICES } from '@/lib/library/schema';

const optDate = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')])
  .transform((v) => (v === '' ? null : new Date(`${v}T00:00:00+03:00`)));

export const wizardInput = z.object({
  clientMode: z.enum(['existing', 'new']),
  clientId: z.string().trim().default(''),
  client: clientInput.partial().default({}),
  frameworkId: z.string().trim().min(1, 'Choose a framework'),
  engagementName: z.string().trim().min(1, 'Name the engagement').max(120),
  startDate: optDate,
  targetDate: optDate,
  auditDate: optDate,
  certificationBody: z.string().trim().max(120).default(''),
  noOt: z.boolean().default(false),
  noDevelopment: z.boolean().default(false),
  track: z.enum(['STANDARD', 'FAST']),
  isoOperatingDays: z.string().default(''),
  vendors: z.partialRecord(z.enum(VENDOR_SERVICES), z.string().trim()).default({}),
}).superRefine((v, ctx) => {
  if (v.clientMode === 'existing' && !v.clientId) ctx.addIssue({ code: 'custom', message: 'Choose a client', path: ['clientId'] });
  if (v.clientMode === 'new' && !v.client.name) ctx.addIssue({ code: 'custom', message: 'Enter the client name', path: ['client', 'name'] });
  if (v.startDate && v.targetDate && v.targetDate < v.startDate) ctx.addIssue({ code: 'custom', message: 'The target date is before the start date', path: ['targetDate'] });
  if (v.targetDate && v.auditDate && v.auditDate < v.targetDate) ctx.addIssue({ code: 'custom', message: 'The audit date is before the readiness target', path: ['auditDate'] });
});
export type WizardInput = z.input<typeof wizardInput>;

/** Domain 16 controls 16.1–16.7 cover in-house software development; 16.8 (mobile code) applies to everyone. */
export const DEV_ITEM_REF_PREFIX = '16.1';

export async function startEngagement(actorId: string, raw: WizardInput, ip: string | null):
  Promise<{ ok: true; slug: string; engagementId: string } | { ok: false; error: string }> {
  const p = wizardInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? 'Invalid input' };
  const v = p.data;
  const db = getDb();

  let clientId = v.clientId;
  let slug: string;
  if (v.clientMode === 'new') {
    const c = await createClient(actorId, { name: v.client.name ?? '', nameAr: v.client.nameAr ?? '', shortCode: v.client.shortCode ?? '', sector: v.client.sector ?? '' });
    if (!c.ok) return c;
    clientId = c.id; slug = c.slug;
  } else {
    const [c] = await db.select({ slug: schema.clients.slug }).from(schema.clients).where(eq(schema.clients.id, clientId));
    if (!c) return { ok: false, error: 'Client not found' };
    slug = c.slug;
  }
  const [fw] = await db.select({ id: schema.frameworks.id }).from(schema.frameworks).where(eq(schema.frameworks.id, v.frameworkId));
  if (!fw) return { ok: false, error: 'Framework not found' };

  const { engagementId } = await createEngagement({
    clientId, frameworkId: v.frameworkId, name: v.engagementName,
    startDate: v.startDate, targetDate: v.targetDate, auditDate: v.auditDate,
    notApplicableScopes: v.noOt ? ['OT'] : [], actorId,
  });
  if (v.certificationBody) await db.update(schema.engagements).set({ certificationBody: v.certificationBody }).where(eq(schema.engagements.id, engagementId));
  if (v.noDevelopment) {
    const rows = await db.update(schema.items).set({ status: 'NOT_APPLICABLE', notes: 'Not applicable: the client does no in-house software development (set when the engagement started).', updatedAt: new Date() })
      .where(and(eq(schema.items.engagementId, engagementId), eq(schema.items.domainNumber, 16), like(schema.items.ref, `${DEV_ITEM_REF_PREFIX}%`)))
      .returning({ id: schema.items.id });
    if (rows.length) await audit({ actorId, clientId, entityType: 'engagement', entityId: engagementId, action: 'engagement.scope_excluded', ip, diff: { scope: 'software development', items: rows.length } });
  }
  const plan = await savePlanSettings(actorId, engagementId, { track: v.track, isoOperatingDays: v.isoOperatingDays, isoConfirmation: '', vendors: v.vendors }, ip);
  if (!plan.ok) return { ok: false, error: plan.error ?? 'Could not save the plan' };
  return { ok: true, slug, engagementId };
}

