import { NextResponse } from 'next/server';
import { getCurrentAdmin } from '@/lib/session';
import { buildEngagementWorkbook } from '@/lib/export/engagement-xlsx';
import { audit } from '@/lib/audit';
import { getDb, schema } from '@/lib/db';
import { eq } from 'drizzle-orm';

export async function GET(_req: Request, ctx: { params: Promise<{ engagementId: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { engagementId } = await ctx.params;
  const out = await buildEngagementWorkbook(engagementId);
  if (!out) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const [e] = await getDb().select({ clientId: schema.engagements.clientId }).from(schema.engagements).where(eq(schema.engagements.id, engagementId));
  await audit({ actorId: admin.id, clientId: e?.clientId, entityType: 'engagement', entityId: engagementId, action: 'engagement.exported' });
  return new NextResponse(new Uint8Array(out.buffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(out.fileName)}`,
      'Cache-Control': 'private, no-store',
    },
  });
}
