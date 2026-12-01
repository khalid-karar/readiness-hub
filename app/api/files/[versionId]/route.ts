import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getCurrentAdmin } from '@/lib/session';
import { getDb, schema } from '@/lib/db';
import { getDownload } from '@/lib/storage';
import { audit } from '@/lib/audit';

const INLINE = new Set(['application/pdf', 'image/png', 'image/jpeg']);

/** Session check first, then a 5-minute presigned URL (S3) or the bytes (local dev). Never a public path. */
export async function GET(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { versionId } = await ctx.params;
  const [row] = await getDb()
    .select({ v: schema.documentVersions, clientId: schema.documents.clientId })
    .from(schema.documentVersions)
    .innerJoin(schema.documents, eq(schema.documents.id, schema.documentVersions.documentId))
    .where(eq(schema.documentVersions.id, versionId));
  if (!row) return NextResponse.json({ error: 'not found' }, { status: 404 });
  await audit({ actorId: admin.id, clientId: row.clientId, entityType: 'document', entityId: row.v.documentId, action: 'document.downloaded', diff: { versionNo: row.v.versionNo } });
  const dl = await getDownload(row.v.storageKey, row.v.fileName, row.v.mimeType);
  if (dl.kind === 'redirect') return NextResponse.redirect(dl.url, 302);
  const disposition = INLINE.has(row.v.mimeType) ? 'inline' : 'attachment';
  return new NextResponse(new Uint8Array(dl.data), {
    headers: {
      'Content-Type': row.v.mimeType,
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(row.v.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
