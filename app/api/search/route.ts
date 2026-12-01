import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getCurrentAdmin } from '@/lib/session';
import { getDb, schema } from '@/lib/db';
import { search } from '@/lib/services/search';

export async function GET(req: Request) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const q = new URL(req.url).searchParams.get('q')?.trim() ?? '';
  if (q) return NextResponse.json(await search(q));
  const db = getDb();
  const [pinned, recent] = await Promise.all([
    db.select({ id: schema.clients.id, title: schema.clients.name, code: schema.clients.shortCode, slug: schema.clients.slug })
      .from(schema.pinnedClients).innerJoin(schema.clients, eq(schema.clients.id, schema.pinnedClients.clientId))
      .where(eq(schema.pinnedClients.adminId, admin.id)).limit(10),
    db.select().from(schema.recentViews).where(eq(schema.recentViews.adminId, admin.id)).orderBy(desc(schema.recentViews.viewedAt)).limit(10),
  ]);
  return NextResponse.json({
    pinned: pinned.map((p) => ({ id: p.id, title: p.title, subtitle: 'Pinned client', clientCode: p.code, href: `/c/${p.slug}` })),
    recent: recent.map((r) => ({ id: r.id, title: r.label, subtitle: r.entityType, clientCode: '', href: r.href })),
  });
}
