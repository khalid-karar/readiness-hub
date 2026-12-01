import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assertSameOrigin, clientIp, getCurrentAdmin } from '@/lib/session';
import { uploadEvidence } from '@/lib/services/documents';
import { MAX_UPLOAD_BYTES } from '@/lib/filetype';

const fields = z.object({
  clientId: z.string().min(1),
  engagementId: z.string().optional(),
  itemId: z.string().optional(),
  documentId: z.string().optional(),
  title: z.string().max(200).optional(),
  category: z.string().max(80).optional(),
  note: z.string().max(500).optional(),
});

export async function POST(req: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try { await assertSameOrigin(); } catch { return NextResponse.json({ error: 'forbidden' }, { status: 403 }); }
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 1024 * 1024) return NextResponse.json({ error: 'The file is larger than 50 MB.' }, { status: 413 });
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  const parsed = fields.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string')));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const res = await uploadEvidence({ actorId: admin.id, ...parsed.data, fileName: file.name, data: Buffer.from(await file.arrayBuffer()), ip: await clientIp() });
  return NextResponse.json(res, { status: res.ok ? 200 : 422 });
}
