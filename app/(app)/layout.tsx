import type { ReactNode } from 'react';
import Link from 'next/link';
import { eq } from 'drizzle-orm';
import { requireAdmin } from '@/lib/session';
import { getDb, schema } from '@/lib/db';
import Palette from '@/components/Palette';
import SearchButton from '@/components/SearchButton';
import { signOutAction } from './actions';

const daily = [
  { href: '/', label: 'Today' },
  { href: '/clients', label: 'Clients' },
  { href: '/tasks', label: 'Tasks' },
  { href: '/documents', label: 'Documents' },
];
const setup = [
  { href: '/frameworks', label: 'Frameworks' },
  { href: '/admin/vendors', label: 'Vendors' },
  { href: '/admin/ai', label: 'AI settings' },
  { href: '/admin/users', label: 'Admins' },
  { href: '/admin/audit', label: 'Audit log' },
];

export default async function AppLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const db = getDb();
  const [pinned, views] = await Promise.all([
    db.select({ name: schema.clients.name, code: schema.clients.shortCode, slug: schema.clients.slug })
      .from(schema.pinnedClients).innerJoin(schema.clients, eq(schema.clients.id, schema.pinnedClients.clientId))
      .where(eq(schema.pinnedClients.adminId, admin.id)),
    db.select().from(schema.savedViews).where(eq(schema.savedViews.adminId, admin.id)),
  ]);
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 flex-col bg-navy p-3 text-slate-200 md:flex print:hidden">
        <Link href="/" className="mb-4 px-2 text-lg font-semibold text-white">Readiness <span className="text-gold">Hub</span></Link>
        <nav className="space-y-0.5 text-sm">
          {daily.map((n) => <Link key={n.href} href={n.href} className="block rounded px-2 py-1.5 hover:bg-white/10">{n.label}</Link>)}
        </nav>
        <details className="mt-5 text-sm" open={false}>
          <summary className="cursor-pointer px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Setup</summary>
          <nav className="mt-1 space-y-0.5">{setup.map((n) => <Link key={n.href} href={n.href} className="block rounded px-2 py-1.5 hover:bg-white/10">{n.label}</Link>)}</nav>
        </details>
        {pinned.length > 0 && (
          <div className="mt-5">
            <div className="px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Pinned</div>
            {pinned.map((p) => (
              <Link key={p.slug} href={`/c/${p.slug}`} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-white/10">
                <span className="rounded bg-gold px-1 text-[10px] font-bold text-navy">{p.code}</span><span className="truncate">{p.name}</span>
              </Link>
            ))}
          </div>
        )}
        {views.length > 0 && (
          <div className="mt-5">
            <div className="px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Saved views</div>
            {views.map((v) => <Link key={v.id} href={v.href} className="block truncate rounded px-2 py-1.5 text-sm hover:bg-white/10">{v.name}</Link>)}
          </div>
        )}
        <div className="mt-auto border-t border-white/10 px-2 pt-3 text-xs">
          <div className="truncate text-slate-300">{admin.name}</div>
          <form action={signOutAction}><button className="mt-1 text-slate-400 underline hover:text-white">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur print:hidden">
          <SearchButton />
        </header>
        <main className="p-4">{children}</main>
      </div>
      <Palette />
    </div>
  );
}
