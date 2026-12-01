import { createHash } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { audit } from '@/lib/audit';
import { safeFileName, validateUpload } from '@/lib/filetype';
import { putObject } from '@/lib/storage';
import { buildSearchText } from '@/lib/search-text';

export type UploadInput = {
  actorId: string;
  clientId: string;
  engagementId?: string | null;
  /** Add a new version to this document instead of creating one. */
  documentId?: string | null;
  /** Link the document to this item as evidence. */
  itemId?: string | null;
  fileName: string;
  data: Buffer;
  title?: string;
  category?: string;
  note?: string;
  tags?: string[];
  ip?: string | null;
};
export type UploadResult =
  | { ok: true; documentId: string; versionId: string; versionNo: number }
  | { ok: false; error: string; duplicateDocumentId?: string };

export async function uploadEvidence(input: UploadInput): Promise<UploadResult> {
  const check = validateUpload(input.fileName, input.data);
  if (!check.ok) return check;
  const db = getDb();
  const sha256 = createHash('sha256').update(input.data).digest('hex');
  const fileName = safeFileName(input.fileName);

  let documentId = input.documentId ?? null;
  if (documentId) {
    const [doc] = await db.select().from(schema.documents).where(and(eq(schema.documents.id, documentId), eq(schema.documents.clientId, input.clientId)));
    if (!doc) return { ok: false, error: 'Document not found for this client.' };
    const [dupe] = await db.select().from(schema.documentVersions).where(and(eq(schema.documentVersions.documentId, documentId), eq(schema.documentVersions.sha256, sha256)));
    if (dupe) return { ok: false, error: 'This exact file is already a version of this document.', duplicateDocumentId: documentId };
  } else {
    // Same bytes already stored for this client: offer to link instead of storing twice.
    const [dupe] = await db
      .select({ documentId: schema.documentVersions.documentId })
      .from(schema.documentVersions)
      .innerJoin(schema.documents, eq(schema.documents.id, schema.documentVersions.documentId))
      .where(and(eq(schema.documents.clientId, input.clientId), eq(schema.documentVersions.sha256, sha256)));
    if (dupe) {
      if (input.itemId) await linkEvidence(input.actorId, input.itemId, dupe.documentId, input.clientId);
      return { ok: false, error: 'This file already exists for this client; it was linked instead of stored again.', duplicateDocumentId: dupe.documentId };
    }
  }

  const title = input.title?.trim() || fileName.replace(/\.[^.]+$/, '');
  if (!documentId) {
    const [doc] = await db
      .insert(schema.documents)
      .values({ clientId: input.clientId, engagementId: input.engagementId ?? null, title, category: input.category || null, tags: input.tags ?? [], createdById: input.actorId, searchText: '' })
      .returning({ id: schema.documents.id });
    documentId = doc.id;
  }
  const [last] = await db.select({ n: schema.documentVersions.versionNo }).from(schema.documentVersions).where(eq(schema.documentVersions.documentId, documentId)).orderBy(desc(schema.documentVersions.versionNo)).limit(1);
  const versionNo = (last?.n ?? 0) + 1;
  const storageKey = `clients/${input.clientId}/docs/${documentId}/v${versionNo}/${fileName}`;
  await putObject(storageKey, input.data, check.mime);
  const [version] = await db
    .insert(schema.documentVersions)
    .values({ documentId, versionNo, storageKey, fileName, mimeType: check.mime, sizeBytes: input.data.length, sha256, note: input.note || null, uploadedById: input.actorId })
    .returning({ id: schema.documentVersions.id });
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, documentId));
  await db
    .update(schema.documents)
    .set({ currentVersionId: version.id, updatedAt: new Date(), searchText: buildSearchText(doc.title, fileName, doc.category, doc.tags) })
    .where(eq(schema.documents.id, documentId));
  if (input.itemId) await linkEvidence(input.actorId, input.itemId, documentId, input.clientId);
  await audit({ actorId: input.actorId, clientId: input.clientId, entityType: 'document', entityId: documentId, action: versionNo === 1 ? 'document.uploaded' : 'document.version_added', diff: { versionNo, fileName, sizeBytes: input.data.length }, ip: input.ip });
  return { ok: true, documentId, versionId: version.id, versionNo };
}

export async function linkEvidence(actorId: string, itemId: string, documentId: string, clientId: string): Promise<void> {
  await getDb().insert(schema.itemEvidence).values({ itemId, documentId }).onConflictDoNothing();
  await audit({ actorId, clientId, entityType: 'item', entityId: itemId, action: 'item.evidence_linked', diff: { documentId } });
}

export async function unlinkEvidence(actorId: string, itemId: string, documentId: string, clientId: string): Promise<void> {
  await getDb().delete(schema.itemEvidence).where(and(eq(schema.itemEvidence.itemId, itemId), eq(schema.itemEvidence.documentId, documentId)));
  await audit({ actorId, clientId, entityType: 'item', entityId: itemId, action: 'item.evidence_unlinked', diff: { documentId } });
}

export async function setDocumentStatus(actorId: string, documentId: string, status: (typeof schema.docStatus.enumValues)[number]): Promise<void> {
  const [doc] = await getDb().update(schema.documents).set({ status, updatedAt: new Date() }).where(eq(schema.documents.id, documentId)).returning({ clientId: schema.documents.clientId });
  if (doc) await audit({ actorId, clientId: doc.clientId, entityType: 'document', entityId: documentId, action: 'document.status_changed', diff: { status } });
}
