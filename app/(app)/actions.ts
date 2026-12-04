'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { assertSameOrigin, clientIp, requireAdmin } from '@/lib/session';
import { revokeAllSessions, revokeSession, SESSION_COOKIE } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';
import { ITEM_STATUSES, TASK_STATUSES, DOC_STATUSES, CLIENT_STATUSES } from '@/lib/db/schema';
import { audit } from '@/lib/audit';
import { createAdmin, deactivateAdmin, reactivateAdmin } from '@/lib/admins';
import { addContact, createClient, setClientStatus, togglePin } from '@/lib/services/clients';
import { createEngagement } from '@/lib/services/engagements';
import { bulkUpdateItems, setItemCheck, updateItem } from '@/lib/services/items';
import { createTask, setTaskStatus } from '@/lib/services/tasks';
import { linkEvidence, setDocumentStatus, unlinkEvidence } from '@/lib/services/documents';
import { parseFrameworkXlsx } from '@/lib/import/framework-xlsx';
import { commitFramework } from '@/lib/import/commit';
import { buildSearchText } from '@/lib/search-text';
import { saveAiSettings, testAiConnection } from '@/lib/services/ai-settings';
import { createVendor, setVendorActive, setVendorServiceActive, upsertVendorService } from '@/lib/services/vendors';
import { applyPlanDueDates, lockBaseline, savePlanSettings } from '@/lib/services/engagement-plan';
import { VENDOR_SERVICES } from '@/lib/library/schema';
import { reviewItemEvidence } from '@/lib/ai/review';
import { startEngagement } from '@/lib/services/onboarding';

/** Only same-site relative paths are allowed as redirect targets. */
async function safeReturn(raw: FormDataEntryValue | null, fallback = '/'): Promise<string> {
  const s = typeof raw === 'string' ? raw : '';
  return s.startsWith('/') && !s.startsWith('//') && !s.includes('\\') ? s : fallback;
}

function withFlash(path: string, msg: string): string {
  const u = new URL(path, 'http://x');
  u.searchParams.set('flash', msg);
  return u.pathname + u.search;
}

async function guard() {
  await assertSameOrigin();
  return requireAdmin();
}

export async function signOutAction(): Promise<void> {
  const admin = await requireAdmin();
  await revokeSession(admin.sessionId);
  await audit({ actorId: admin.id, entityType: 'auth', entityId: admin.id, action: 'auth.logout', ip: await clientIp() });
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}

export async function signOutEverywhereAction(): Promise<void> {
  const admin = await guard();
  await revokeAllSessions(admin.id);
  await audit({ actorId: admin.id, entityType: 'auth', entityId: admin.id, action: 'auth.logout_all', ip: await clientIp() });
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/login');
}

/* ---------- admins ---------- */
export async function createAdminAction(formData: FormData): Promise<void> {
  const me = await guard();
  const res = await createAdmin(me.id, String(formData.get('email') ?? ''), String(formData.get('name') ?? ''), await clientIp());
  redirect(res.ok ? '/admin/users' : withFlash('/admin/users', res.error));
}
export async function deactivateAdminAction(formData: FormData): Promise<void> {
  const me = await guard();
  const res = await deactivateAdmin(me.id, String(formData.get('id') ?? ''), await clientIp());
  redirect(res.ok ? '/admin/users' : withFlash('/admin/users', res.error));
}
export async function reactivateAdminAction(formData: FormData): Promise<void> {
  const me = await guard();
  await reactivateAdmin(me.id, String(formData.get('id') ?? ''), await clientIp());
  redirect('/admin/users');
}

/* ---------- AI settings ---------- */
export async function saveAiSettingsAction(formData: FormData): Promise<void> {
  const me = await guard();
  const res = await saveAiSettings(me.id, {
    region: String(formData.get('region') ?? ''), model: String(formData.get('model') ?? ''),
    projectId: String(formData.get('projectId') ?? ''), apiKey: String(formData.get('apiKey') ?? ''),
  }, await clientIp());
  revalidatePath('/admin/ai');
  redirect(withFlash('/admin/ai', res.ok ? 'Settings saved. Run a connection test.' : res.error ?? 'Could not save.'));
}
export async function testAiConnectionAction(): Promise<void> {
  const me = await guard();
  await testAiConnection(me.id, await clientIp());
  revalidatePath('/admin/ai');
  redirect('/admin/ai');
}

/* ---------- vendors ---------- */
const f = (fd: FormData, k: string) => String(fd.get(k) ?? '');
export async function createVendorAction(fd: FormData): Promise<void> {
  const me = await guard();
  const r = await createVendor(me.id, { name: f(fd, 'name'), contactName: f(fd, 'contactName'), email: f(fd, 'email'), phone: f(fd, 'phone'), notes: f(fd, 'notes') }, await clientIp());
  redirect(withFlash('/admin/vendors', r.ok ? 'Vendor added. Now add the services it delivers.' : r.error ?? 'Could not add vendor.'));
}
export async function setVendorActiveAction(fd: FormData): Promise<void> {
  const me = await guard();
  await setVendorActive(me.id, f(fd, 'vendorId'), f(fd, 'active') === '1', await clientIp());
  redirect('/admin/vendors');
}
export async function saveVendorServiceAction(fd: FormData): Promise<void> {
  const me = await guard();
  const r = await upsertVendorService(me.id, { vendorId: f(fd, 'vendorId'), service: f(fd, 'service'), standardDays: f(fd, 'standardDays'), fastDays: f(fd, 'fastDays'), notes: f(fd, 'notes') }, await clientIp());
  redirect(withFlash('/admin/vendors', r.ok ? 'Service saved. Plans using this vendor now use the new timing.' : r.error ?? 'Could not save service.'));
}
export async function setVendorServiceActiveAction(fd: FormData): Promise<void> {
  const me = await guard();
  await setVendorServiceActive(me.id, f(fd, 'vendorServiceId'), f(fd, 'active') === '1', await clientIp());
  redirect('/admin/vendors');
}

/* ---------- engagement plan ---------- */
export async function savePlanAction(fd: FormData): Promise<void> {
  const me = await guard();
  const back = await safeReturn(fd.get('returnTo'));
  const vendors = Object.fromEntries(VENDOR_SERVICES.map((s) => [s, f(fd, `vendor_${s}`)]));
  const r = await savePlanSettings(me.id, f(fd, 'engagementId'), { track: f(fd, 'track'), isoOperatingDays: f(fd, 'isoOperatingDays'), isoConfirmation: f(fd, 'isoConfirmation'), vendors }, await clientIp());
  revalidatePath(back.split('?')[0]!);
  redirect(withFlash(back, r.ok ? 'Plan updated.' : r.error ?? 'Could not save plan.'));
}
export async function applyPlanDatesAction(fd: FormData): Promise<void> {
  const me = await guard();
  const back = await safeReturn(fd.get('returnTo'));
  const r = await applyPlanDueDates(me.id, f(fd, 'engagementId'), await clientIp());
  revalidatePath(back.split('?')[0]!);
  redirect(withFlash(back, r.ok ? `Due dates set on ${r.updated} item(s).` : r.error ?? 'Could not apply dates.'));
}

export async function lockBaselineAction(fd: FormData): Promise<void> {
  const me = await guard();
  const back = await safeReturn(fd.get('returnTo'));
  const r = await lockBaseline(me.id, f(fd, 'engagementId'), f(fd, 'reason'), await clientIp());
  revalidatePath(back.split('?')[0]!);
  redirect(withFlash(back, r.ok ? 'Baseline locked. Slip is now measured against it.' : r.error ?? 'Could not lock baseline.'));
}

/* ---------- new engagement wizard ---------- */
export async function startEngagementAction(_prev: { error?: string } | null, fd: FormData): Promise<{ error?: string }> {
  const me = await guard();
  const r = await startEngagement(me.id, {
    clientMode: f(fd, 'clientMode') === 'new' ? 'new' : 'existing',
    clientId: f(fd, 'clientId'),
    client: { name: f(fd, 'clientName'), nameAr: f(fd, 'clientNameAr'), shortCode: f(fd, 'shortCode'), sector: f(fd, 'sector') },
    frameworkId: f(fd, 'frameworkId'), engagementName: f(fd, 'engagementName'),
    startDate: f(fd, 'startDate'), targetDate: f(fd, 'targetDate'), auditDate: f(fd, 'auditDate'), certificationBody: f(fd, 'certificationBody'),
    noOt: fd.get('noOt') === 'on', noDevelopment: fd.get('noDevelopment') === 'on',
    track: f(fd, 'track') === 'FAST' ? 'FAST' : 'STANDARD', isoOperatingDays: f(fd, 'isoOperatingDays'),
    vendors: Object.fromEntries(VENDOR_SERVICES.map((s) => [s, f(fd, `vendor_${s}`)])),
  }, await clientIp());
  if (!r.ok) return { error: r.error };
  revalidatePath('/', 'layout');
  redirect(`/c/${r.slug}/e/${r.engagementId}?tab=start`);
}

export async function confirmStartAction(fd: FormData): Promise<void> {
  const me = await guard();
  const eid = f(fd, 'engagementId');
  const back = await safeReturn(fd.get('returnTo'));
  const ip = await clientIp();
  const r = await lockBaseline(me.id, eid, '', ip);
  if (!r.ok) redirect(withFlash(back, r.error ?? 'Could not lock the baseline.'));
  const d = await applyPlanDueDates(me.id, eid, ip);
  revalidatePath(back.split('?')[0]!, 'layout');
  redirect(withFlash(back.replace('tab=start', 'tab=overview'), `Baseline locked and due dates set on ${d.ok ? d.updated : 0} item(s). The engagement is live.`));
}

/* ---------- AI evidence review ---------- */
export async function runAiReviewAction(fd: FormData): Promise<void> {
  const me = await guard();
  const back = await safeReturn(fd.get('returnTo'));
  const r = await reviewItemEvidence(me.id, f(fd, 'itemId'), await clientIp());
  redirect(withFlash(back, r.ok ? `AI review done: ${r.verdict}. A person still approves.` : r.error ?? 'AI review failed.'));
}

/* ---------- clients ---------- */
export async function createClientAction(formData: FormData): Promise<void> {
  const me = await guard();
  const res = await createClient(me.id, {
    name: String(formData.get('name') ?? ''),
    nameAr: String(formData.get('nameAr') ?? ''),
    shortCode: String(formData.get('shortCode') ?? ''),
    sector: String(formData.get('sector') ?? ''),
  });
  redirect(res.ok ? `/c/${res.slug}` : withFlash('/clients', res.error));
}

export async function setClientStatusAction(formData: FormData): Promise<void> {
  const me = await guard();
  const status = z.enum(CLIENT_STATUSES).parse(formData.get('status'));
  await setClientStatus(me.id, String(formData.get('clientId')), status);
  redirect(await safeReturn(formData.get('returnTo'), '/clients'));
}

export async function togglePinAction(formData: FormData): Promise<void> {
  const me = await guard();
  await togglePin(me.id, String(formData.get('clientId')));
  const back = await safeReturn(formData.get('returnTo'));
  revalidatePath('/', 'layout');
  redirect(back);
}

export async function addContactAction(formData: FormData): Promise<void> {
  const me = await guard();
  await addContact(me.id, String(formData.get('clientId')), {
    name: String(formData.get('name') ?? ''), role: String(formData.get('role') ?? ''),
    email: String(formData.get('email') ?? ''), phone: String(formData.get('phone') ?? ''),
  });
  redirect(await safeReturn(formData.get('returnTo')));
}

export async function createEngagementAction(formData: FormData): Promise<void> {
  const me = await guard();
  const clientId = String(formData.get('clientId'));
  const back = await safeReturn(formData.get('returnTo'));
  const frameworkId = String(formData.get('frameworkId') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  if (!frameworkId || !name) redirect(withFlash(back, 'Choose a framework and enter a name.'));
  const date = (k: string) => { const v = String(formData.get(k) ?? ''); return v ? new Date(v) : null; };
  const noOt = formData.get('noOt') === 'on';
  const { engagementId } = await createEngagement({
    clientId, frameworkId, name, targetDate: date('targetDate'), auditDate: date('auditDate'),
    notApplicableScopes: noOt ? ['OT'] : [], actorId: me.id,
  });
  const [c] = await getDb().select({ slug: schema.clients.slug }).from(schema.clients).where(eq(schema.clients.id, clientId));
  redirect(`/c/${c.slug}/e/${engagementId}`);
}

export async function updateEngagementAction(formData: FormData): Promise<void> {
  const me = await guard();
  const id = String(formData.get('engagementId'));
  const date = (k: string) => { const v = String(formData.get(k) ?? ''); return v ? new Date(v) : null; };
  const status = z.enum(schema.engagementStatus.enumValues).parse(formData.get('status'));
  const [e] = await getDb().update(schema.engagements)
    .set({ status, startDate: date('startDate'), targetDate: date('targetDate'), auditDate: date('auditDate'), certificationBody: String(formData.get('certificationBody') ?? '') || null })
    .where(eq(schema.engagements.id, id)).returning({ clientId: schema.engagements.clientId });
  if (e) await audit({ actorId: me.id, clientId: e.clientId, entityType: 'engagement', entityId: id, action: 'engagement.updated' });
  redirect(await safeReturn(formData.get('returnTo')));
}

/* ---------- items ---------- */
export async function setItemStatusAction(itemId: string, status: string, returnTo: string): Promise<{ ok: boolean; error?: string }> {
  const me = await guard();
  const parsed = z.enum(ITEM_STATUSES).safeParse(status);
  if (!parsed.success) return { ok: false };
  const res = await updateItem(me.id, itemId, { status: parsed.data }, await clientIp());
  revalidatePath((await safeReturn(returnTo)).split('?')[0], 'layout');
  return { ok: res.ok, error: res.error };
}

export async function setItemCheckAction(itemId: string, criterion: number, checked: boolean): Promise<{ ok: boolean; error?: string }> {
  const me = await guard();
  const p = z.object({ itemId: z.string().min(1), criterion: z.number().int().min(0).max(50), checked: z.boolean() }).safeParse({ itemId, criterion, checked });
  if (!p.success) return { ok: false, error: 'Invalid input' };
  return setItemCheck(me.id, p.data.itemId, p.data.criterion, p.data.checked, await clientIp());
}

export async function updateItemAction(formData: FormData): Promise<void> {
  const me = await guard();
  const patch: Record<string, unknown> = {};
  for (const k of ['status', 'priority', 'dueDate', 'assigneeAdminId', 'ownerText', 'gapAction', 'notes', 'issuer', 'issueDate', 'expiryDate', 'mgmtApprovedAt', 'companyNameVisible', 'evidenceDateVisible']) {
    if (formData.has(k)) patch[k] = String(formData.get(k));
  }
  const res = await updateItem(me.id, String(formData.get('itemId')), patch, await clientIp());
  const back = await safeReturn(formData.get('returnTo'));
  redirect(res.ok ? back : withFlash(back, res.error ?? 'Could not save.'));
}

export async function bulkItemsAction(formData: FormData): Promise<void> {
  const me = await guard();
  const ids = formData.getAll('ids').map(String);
  const patch: Record<string, unknown> = {};
  for (const k of ['status', 'assigneeAdminId', 'dueDate', 'priority']) {
    const v = String(formData.get(`bulk_${k}`) ?? '');
    if (v) patch[k] = v === '__none__' ? '' : v;
  }
  const back = await safeReturn(formData.get('returnTo'));
  if (!ids.length || !Object.keys(patch).length) redirect(withFlash(back, 'Select items and choose a change to apply.'));
  const n = await bulkUpdateItems(me.id, ids, patch, await clientIp());
  redirect(withFlash(back, `Updated ${n} item${n === 1 ? '' : 's'}.`));
}

export async function unlinkEvidenceAction(formData: FormData): Promise<void> {
  const me = await guard();
  await unlinkEvidence(me.id, String(formData.get('itemId')), String(formData.get('documentId')), String(formData.get('clientId')));
  redirect(await safeReturn(formData.get('returnTo')));
}

export async function linkEvidenceAction(formData: FormData): Promise<void> {
  const me = await guard();
  const documentId = String(formData.get('documentId') ?? '');
  if (documentId) await linkEvidence(me.id, String(formData.get('itemId')), documentId, String(formData.get('clientId')));
  redirect(await safeReturn(formData.get('returnTo')));
}

export async function addCommentAction(formData: FormData): Promise<void> {
  const me = await guard();
  const body = String(formData.get('body') ?? '').trim().slice(0, 4000);
  if (body) {
    const entityType = z.enum(['ITEM', 'DOCUMENT', 'TASK', 'ENGAGEMENT']).parse(formData.get('entityType'));
    const clientId = String(formData.get('clientId'));
    const entityId = String(formData.get('entityId'));
    await getDb().insert(schema.comments).values({ clientId, entityType, entityId, body, authorId: me.id });
    await audit({ actorId: me.id, clientId, entityType: entityType.toLowerCase(), entityId, action: 'comment.added' });
  }
  redirect(await safeReturn(formData.get('returnTo')));
}

/* ---------- tasks ---------- */
export async function createTaskAction(formData: FormData): Promise<void> {
  const me = await guard();
  const res = await createTask(me.id, Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === 'string')));
  const back = await safeReturn(formData.get('returnTo'));
  redirect(res.ok ? back : withFlash(back, res.error));
}

export async function setTaskStatusAction(taskId: string, status: string, returnTo: string): Promise<{ ok: boolean }> {
  const me = await guard();
  const parsed = z.enum(TASK_STATUSES).safeParse(status);
  if (!parsed.success) return { ok: false };
  await setTaskStatus(me.id, taskId, parsed.data);
  revalidatePath((await safeReturn(returnTo)).split('?')[0], 'layout');
  return { ok: true };
}

/* ---------- documents ---------- */
export async function setDocumentStatusAction(formData: FormData): Promise<void> {
  const me = await guard();
  const status = z.enum(DOC_STATUSES).parse(formData.get('status'));
  await setDocumentStatus(me.id, String(formData.get('documentId')), status);
  redirect(await safeReturn(formData.get('returnTo')));
}

export async function updateDocumentAction(formData: FormData): Promise<void> {
  const me = await guard();
  const id = String(formData.get('documentId'));
  const tags = String(formData.get('tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 20);
  const title = String(formData.get('title') ?? '').trim();
  const category = String(formData.get('category') ?? '').trim() || null;
  const db = getDb();
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, id));
  if (doc && title) {
    const [v] = doc.currentVersionId ? await db.select().from(schema.documentVersions).where(eq(schema.documentVersions.id, doc.currentVersionId)) : [];
    await db.update(schema.documents).set({ title, category, tags, updatedAt: new Date(), searchText: buildSearchText(title, v?.fileName, category, tags) }).where(eq(schema.documents.id, id));
    await audit({ actorId: me.id, clientId: doc.clientId, entityType: 'document', entityId: id, action: 'document.updated' });
  }
  redirect(await safeReturn(formData.get('returnTo')));
}

/* ---------- saved views ---------- */
export async function saveViewAction(formData: FormData): Promise<void> {
  const me = await guard();
  const name = String(formData.get('name') ?? '').trim().slice(0, 60);
  const href = await safeReturn(formData.get('href'));
  if (name) await getDb().insert(schema.savedViews).values({ adminId: me.id, name, href });
  redirect(href);
}
export async function deleteViewAction(formData: FormData): Promise<void> {
  const me = await guard();
  await getDb().delete(schema.savedViews).where(and(eq(schema.savedViews.id, String(formData.get('id'))), eq(schema.savedViews.adminId, me.id)));
  redirect(await safeReturn(formData.get('returnTo')));
}

/* ---------- frameworks ---------- */
export type ImportState = { stage: 'idle' | 'preview' | 'done' | 'error'; message?: string; counts?: { domains: number; documents: number; certificates: number; evidence: number }; warnings?: string[]; created?: number; updated?: number };

export async function importFrameworkAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  await guard();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { stage: 'error', message: 'Choose an .xlsx file.' };
  if (file.size > 10 * 1024 * 1024) return { stage: 'error', message: 'File is larger than 10 MB.' };
  const meta = z.object({ code: z.string().trim().min(2).max(40), name: z.string().trim().min(2).max(120), version: z.string().trim().min(1).max(40) })
    .safeParse({ code: formData.get('code'), name: formData.get('name'), version: formData.get('version') });
  if (!meta.success) return { stage: 'error', message: 'Enter a code, name and version.' };
  let parsed;
  try { parsed = await parseFrameworkXlsx(Buffer.from(await file.arrayBuffer())); } catch { return { stage: 'error', message: 'That file could not be read as an Excel workbook.' }; }
  const count = (k: string) => parsed.requirements.filter((r) => r.kind === k).length;
  const counts = { domains: parsed.domains.length, documents: count('DOCUMENT'), certificates: count('CERTIFICATE'), evidence: count('TECH_EVIDENCE') };
  if (!parsed.requirements.length) return { stage: 'error', message: 'No requirements were found. Check the sheet names and headers.', warnings: parsed.warnings };
  if (formData.get('intent') !== 'commit') return { stage: 'preview', counts, warnings: parsed.warnings };
  const me = await requireAdmin();
  const res = await commitFramework(meta.data, parsed);
  await audit({ actorId: me.id, entityType: 'framework', entityId: res.frameworkId, action: 'framework.imported', diff: { ...counts, created: res.created, updated: res.updated } });
  revalidatePath('/frameworks');
  return { stage: 'done', counts, warnings: parsed.warnings, created: res.created, updated: res.updated };
}
