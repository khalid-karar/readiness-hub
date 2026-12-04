import Link from 'next/link';
import { asc, ne } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { Card, Empty, Flash, btn, input, label } from '@/components/ui';
import { createClientAction } from '../actions';

export default async function Clients({ searchParams }: { searchParams: Promise<{ flash?: string; archived?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const showArchived = sp.archived === '1';
  const list = await getDb().select().from(schema.clients)
    .where(showArchived ? undefined : ne(schema.clients.status, 'ARCHIVED')).orderBy(asc(schema.clients.name));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-navy">Clients</h1>
        <Link className={btn} href="/engagements/new">Start a new engagement</Link>
        <Link className="ml-auto text-sm underline" href={showArchived ? '/clients' : '/clients?archived=1'}>{showArchived ? 'Hide archived' : 'Show archived'}</Link>
      </div>
      <Flash message={sp.flash} />
      <Card>
        {list.length === 0 ? <Empty>No clients yet. Use “Start a new engagement” above to add the first client and plan its work in one go.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} className="flex items-center gap-3 px-1 py-2 hover:bg-slate-50">
                  <span className="rounded bg-navy px-1.5 py-0.5 text-xs font-semibold text-white">{c.shortCode}</span>
                  <span className="font-medium" dir="auto">{c.name}</span>
                  {c.nameAr && <span className="text-slate-500" dir="rtl">{c.nameAr}</span>}
                  <span className="ml-auto text-xs text-slate-500">{c.sector}{c.status !== 'ACTIVE' ? ` · ${c.status.toLowerCase().replace('_', ' ')}` : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Add a client">
        <form action={createClientAction} className="grid gap-3 sm:grid-cols-5">
          <div className="sm:col-span-2"><label className={label} htmlFor="name">Name</label><input id="name" name="name" required className={input} /></div>
          <div><label className={label} htmlFor="nameAr">Arabic name</label><input id="nameAr" name="nameAr" dir="rtl" className={input} /></div>
          <div><label className={label} htmlFor="shortCode">Short code</label><input id="shortCode" name="shortCode" required maxLength={6} placeholder="ACME" className={`${input} uppercase`} /></div>
          <div><label className={label} htmlFor="sector">Sector</label><input id="sector" name="sector" className={input} /></div>
          <div className="sm:col-span-5"><button className={btn}>Create client</button></div>
        </form>
      </Card>
    </div>
  );
}
