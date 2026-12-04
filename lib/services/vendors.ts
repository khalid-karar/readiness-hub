// Vendor setup: who we contract for independent work, and how long they take per track.
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { VENDOR_SERVICES } from '@/lib/library/schema';

type Result = { ok: boolean; error?: string };
const opt = z.string().trim().max(300).transform((v) => (v === '' ? null : v));
const days = z.coerce.number().int().min(0, 'Days cannot be negative').max(730, 'Days must be under 730');

export const vendorInput = z.object({
  name: z.string().trim().min(2, 'Vendor name is required').max(200),
  contactName: opt, email: z.union([z.literal(''), z.string().trim().email('Invalid email')]).transform((v) => (v === '' ? null : v)), phone: opt, notes: opt,
});
export const serviceInput = z.object({
  vendorId: z.string().min(1),
  service: z.enum(VENDOR_SERVICES),
  standardDays: days, fastDays: days,
  notes: opt,
}).refine((v) => v.fastDays <= v.standardDays, { message: 'Fast-track days cannot exceed standard days', path: ['fastDays'] });

export async function listVendors() {
  const db = getDb();
  const [vs, svc] = await Promise.all([
    db.select().from(schema.vendors).orderBy(asc(schema.vendors.name)),
    db.select().from(schema.vendorServices).orderBy(asc(schema.vendorServices.service)),
  ]);
  return vs.map((v) => ({ ...v, services: svc.filter((s) => s.vendorId === v.id) }));
}

export async function createVendor(actorId: string, raw: Record<string, unknown>, ip: string | null): Promise<Result> {
  const p = vendorInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message };
  const db = getDb();
  const [dup] = await db.select({ id: schema.vendors.id }).from(schema.vendors).where(eq(schema.vendors.name, p.data.name));
  if (dup) return { ok: false, error: 'A vendor with this name already exists.' };
  const [v] = await db.insert(schema.vendors).values(p.data).returning({ id: schema.vendors.id });
  await audit({ actorId, entityType: 'vendor', entityId: v!.id, action: 'vendor.created', diff: { name: p.data.name }, ip });
  return { ok: true };
}

export async function setVendorActive(actorId: string, vendorId: string, isActive: boolean, ip: string | null): Promise<Result> {
  const r = await getDb().update(schema.vendors).set({ isActive }).where(eq(schema.vendors.id, vendorId)).returning({ id: schema.vendors.id });
  if (!r.length) return { ok: false, error: 'Vendor not found' };
  await audit({ actorId, entityType: 'vendor', entityId: vendorId, action: isActive ? 'vendor.reactivated' : 'vendor.deactivated', ip });
  return { ok: true };
}

/** Adds a service to a vendor, or updates its days if the vendor already offers it. */
export async function upsertVendorService(actorId: string, raw: Record<string, unknown>, ip: string | null): Promise<Result> {
  const p = serviceInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message };
  const db = getDb();
  const [vendor] = await db.select({ id: schema.vendors.id }).from(schema.vendors).where(eq(schema.vendors.id, p.data.vendorId));
  if (!vendor) return { ok: false, error: 'Vendor not found' };
  const values = { ...p.data, isActive: true, updatedAt: new Date() };
  const [row] = await db.insert(schema.vendorServices).values(values)
    .onConflictDoUpdate({ target: [schema.vendorServices.vendorId, schema.vendorServices.service], set: { standardDays: values.standardDays, fastDays: values.fastDays, notes: values.notes, isActive: true, updatedAt: values.updatedAt } })
    .returning({ id: schema.vendorServices.id });
  await audit({ actorId, entityType: 'vendor', entityId: p.data.vendorId, action: 'vendor.service_saved', diff: { service: p.data.service, standardDays: p.data.standardDays, fastDays: p.data.fastDays, vendorServiceId: row!.id }, ip });
  return { ok: true };
}

export async function setVendorServiceActive(actorId: string, vendorServiceId: string, isActive: boolean, ip: string | null): Promise<Result> {
  const r = await getDb().update(schema.vendorServices).set({ isActive, updatedAt: new Date() }).where(eq(schema.vendorServices.id, vendorServiceId)).returning({ vendorId: schema.vendorServices.vendorId, service: schema.vendorServices.service });
  if (!r.length) return { ok: false, error: 'Service not found' };
  await audit({ actorId, entityType: 'vendor', entityId: r[0]!.vendorId, action: isActive ? 'vendor.service_reactivated' : 'vendor.service_deactivated', diff: { service: r[0]!.service }, ip });
  return { ok: true };
}
