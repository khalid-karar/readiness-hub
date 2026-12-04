import Link from 'next/link';
import { and, desc, eq, ne } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { getClientBySlug, listEngagements, listFrameworks } from '@/lib/queries';
import { loadReadinessItems } from '@/lib/services/dashboard';
import { computeReadiness } from '@/lib/readiness';
import { recordView } from '@/lib/services/clients';
import { Card, Empty, Flash, Progress, btn, btnGhost, input, label } from '@/components/ui';
import { fmtDate, fmtDateTime } from '@/lib/ui';
import { addContactAction, createEngagementAction, setClientStatusAction, togglePinAction } from '../../actions';

export default async function ClientPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ flash?: string }> }) {
  const admin = await requireAdmin();
  const { slug } = await params;
  const sp = await searchParams;
  const client = await getClientBySlug(slug);
  const db = getDb();
  await recordView(admin.id, { entityType: 'Client', entityId: client.id, label: client.name, href: `/c/${slug}` });
  const [engs, frameworks, contacts, docs, tasks, activity, pin] = await Promise.all([
    listEngagements(client.id),
    listFrameworks(),
    db.select().from(schema.clientContacts).where(eq(schema.clientContacts.clientId, client.id)),
    db.select().from(schema.documents).where(and(eq(schema.documents.clientId, client.id), ne(schema.documents.status, 'SUPERSEDED'))).orderBy(desc(schema.documents.updatedAt)).limit(6),
    db.select().from(schema.tasks).where(and(eq(schema.tasks.clientId, client.id), ne(schema.tasks.status, 'DONE'))).orderBy(schema.tasks.dueDate).limit(6),
    db.select().from(schema.activityLog).where(eq(schema.activityLog.clientId, client.id)).orderBy(desc(schema.activityLog.createdAt)).limit(10),
    db.select().from(schema.pinnedClients).where(and(eq(schema.pinnedClients.adminId, admin.id), eq(schema.pinnedClients.clientId, client.id))),
  ]);
  const cards = await Promise.all(engs.map(async ({ e, fw }) => ({ e, fw, r: computeReadiness(await loadReadinessItems(e.id)) })));
  const back = `/c/${slug}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded bg-navy px-2 py-1 text-sm font-semibold text-white">{client.shortCode}</span>
        <h1 className="text-xl font-semibold text-navy" dir="auto">{client.name}</h1>
        {client.nameAr && <span className="text-lg text-slate-500" dir="rtl">{client.nameAr}</span>}
        <div className="ml-auto flex gap-2">
          <Link href={`/c/${slug}/documents`} className={btnGhost}>Documents</Link>
          <Link href={`/c/${slug}/tasks`} className={btnGhost}>Tasks</Link>
          <form action={togglePinAction}><input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={back} /><button className={btnGhost}>{pin.length ? 'Unpin' : 'Pin'}</button></form>
        </div>
      </div>
      <Flash message={sp.flash} />
      <div className="grid gap-4 lg:grid-cols-2">
        {cards.map(({ e, fw, r }) => (
          <Link key={e.id} href={`/c/${slug}/e/${e.id}`} className="rounded-lg border border-slate-200 bg-white p-4 hover:border-gold">
            <div className="flex items-baseline justify-between"><h2 className="font-semibold text-navy">{e.name}</h2><span className="text-xs text-slate-500">{fw} · {e.status.toLowerCase().replace('_', ' ')}</span></div>
            <div className="mt-3 flex items-center gap-3"><Progress value={r.readiness} /><span className="text-lg font-semibold tabular-nums">{r.readiness}%</span></div>
            <div className="mt-2 flex gap-4 text-xs text-slate-500"><span>Approved {r.approvedPct}%</span><span>Target {fmtDate(e.targetDate)}</span><span>Audit {fmtDate(e.auditDate)}</span></div>
          </Link>
        ))}
        {cards.length === 0 && <Card><Empty>No engagement yet. Start one below.</Empty></Card>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Start an engagement" action={<Link href={`/engagements/new?client=${client.id}`} className="text-sm underline">Guided setup (recommended)</Link>}>
          <form action={createEngagementAction} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={back} />
            <div><label className={label} htmlFor="frameworkId">Framework</label>
              <select id="frameworkId" name="frameworkId" required className={input}><option value="">Choose…</option>{frameworks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
            <div><label className={label} htmlFor="ename">Name</label><input id="ename" name="name" required placeholder="KSIA L3 V2 – 2026" className={input} /></div>
            <div><label className={label} htmlFor="targetDate">Readiness target</label><input id="targetDate" type="date" name="targetDate" className={input} /></div>
            <div><label className={label} htmlFor="auditDate">External audit date</label><input id="auditDate" type="date" name="auditDate" className={input} /></div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="noOt" /> Client has no operational technology (mark OT items Not Applicable)</label>
            <div className="sm:col-span-2"><button className={btn}>Create engagement</button></div>
          </form>
        </Card>
        <Card title="Contacts">
          <ul className="mb-3 space-y-1 text-sm">
            {contacts.map((c) => <li key={c.id}><span className="font-medium" dir="auto">{c.name}</span> <span className="text-slate-500">{c.role}</span> <span className="text-slate-400">{c.email} {c.phone}</span></li>)}
            {contacts.length === 0 && <li className="text-slate-500">No contacts yet.</li>}
          </ul>
          <form action={addContactAction} className="grid grid-cols-2 gap-2">
            <input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={back} />
            <input name="name" placeholder="Name" required className={input} aria-label="Contact name" /><input name="role" placeholder="Role" className={input} aria-label="Contact role" />
            <input name="email" type="email" placeholder="Email" className={input} aria-label="Contact email" /><input name="phone" placeholder="Phone" className={input} aria-label="Contact phone" />
            <button className={`${btnGhost} col-span-2`}>Add contact</button>
          </form>
        </Card>
        <Card title="Recent documents" action={<Link className="text-xs underline" href={`/c/${slug}/documents`}>All</Link>}>
          {docs.length === 0 ? <Empty>No documents.</Empty> : <ul className="space-y-1 text-sm">{docs.map((d) => <li key={d.id}><Link className="hover:underline" dir="auto" href={`/c/${slug}/documents?doc=${d.id}`}>{d.title}</Link> <span className="text-xs text-slate-400">{fmtDate(d.updatedAt)}</span></li>)}</ul>}
        </Card>
        <Card title="Open tasks" action={<Link className="text-xs underline" href={`/c/${slug}/tasks`}>All</Link>}>
          {tasks.length === 0 ? <Empty>No open tasks.</Empty> : <ul className="space-y-1 text-sm">{tasks.map((t) => <li key={t.id} dir="auto">{t.title} <span className="text-xs text-slate-400">{fmtDate(t.dueDate)}</span></li>)}</ul>}
        </Card>
        <Card title="Recent activity" className="lg:col-span-2">
          {activity.length === 0 ? <Empty>No activity yet.</Empty> : <ul className="space-y-0.5 text-sm">{activity.map((a) => <li key={a.id} className="flex gap-3"><span className="w-32 shrink-0 text-xs text-slate-400">{fmtDateTime(a.createdAt)}</span><span>{a.action}</span></li>)}</ul>}
        </Card>
      </div>
      <form action={setClientStatusAction} className="text-sm text-slate-500">
        <input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={client.status === 'ARCHIVED' ? back : '/clients'} />
        {client.status === 'ARCHIVED'
          ? <button name="status" value="ACTIVE" className="underline">Restore this client</button>
          : <button name="status" value="ARCHIVED" className="underline">Archive this client</button>}
      </form>
    </div>
  );
}
