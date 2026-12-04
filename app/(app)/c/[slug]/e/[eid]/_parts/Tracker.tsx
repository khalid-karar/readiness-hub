import Link from 'next/link';
import { asc, eq, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { ITEM_STATUSES, type ItemStatus } from '@/lib/db/schema';
import { bucketFromCounts } from '@/lib/readiness';
import { normalize } from '@/lib/normalize';
import { listAdmins } from '@/lib/queries';
import { KIND_LABEL, SCOPE_LABEL, STATUS_LABEL, fmtDate, withParams } from '@/lib/ui';
import { Flash, Progress, btn, btnGhost, input } from '@/components/ui';
import StatusSelect from '@/components/StatusSelect';
import FocusSlash from '@/components/FocusSlash';
import { certPrereqs } from '@/lib/cert-prereqs';
import { bulkItemsAction, saveViewAction } from '@/app/(app)/actions';
import ItemDrawer from './ItemDrawer';

export type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function Tracker({ slug, client, engagement, sp }: { slug: string; client: typeof schema.clients.$inferSelect; engagement: typeof schema.engagements.$inferSelect; sp: SP }) {
  const db = getDb();
  const base = `/c/${slug}/e/${engagement.id}`;
  const admins = await listAdmins();
  const adminName = new Map(admins.map((a) => [a.id, a.name]));
  const [all, evCounts] = await Promise.all([
    db.select().from(schema.items).where(eq(schema.items.engagementId, engagement.id)).orderBy(asc(schema.items.sortOrder)),
    db.select({ itemId: schema.itemEvidence.itemId, n: sql<number>`count(*)::int` }).from(schema.itemEvidence)
      .innerJoin(schema.items, eq(schema.items.id, schema.itemEvidence.itemId)).where(eq(schema.items.engagementId, engagement.id)).groupBy(schema.itemEvidence.itemId),
  ]);
  const evMap = new Map(evCounts.map((e) => [e.itemId, e.n]));

  const f = { status: one(sp.status), kind: one(sp.kind), scope: one(sp.scope), domain: one(sp.domain), assignee: one(sp.assignee), q: one(sp.q), overdue: one(sp.overdue), blocked: one(sp.blocked), ev: one(sp.ev), appr: one(sp.appr) };
  const now = Date.now();
  const q = normalize(f.q);
  const blockedIds = new Set(all.filter((i) => i.kind === 'CERTIFICATE' && i.status !== 'APPROVED' && i.status !== 'NOT_APPLICABLE' && (certPrereqs(i, all)?.blockers ?? 0) > 0).map((i) => i.id));
  const rows = all.filter((i) =>
    (!f.status || i.status === f.status) && (!f.kind || i.kind === f.kind) && (!f.scope || i.itScope === f.scope) &&
    (!f.domain || String(i.domainNumber ?? 'none') === f.domain) &&
    (!f.assignee || (f.assignee === 'none' ? !i.assigneeAdminId : i.assigneeAdminId === f.assignee)) &&
    (!q || q.split(' ').every((t) => i.searchText.includes(t))) &&
    (!f.overdue || (i.dueDate && i.dueDate.getTime() < now && i.status !== 'APPROVED' && i.status !== 'NOT_APPLICABLE')) &&
    (!f.blocked || blockedIds.has(i.id)) &&
    (!f.ev || (f.ev === 'none' ? !evMap.get(i.id) && i.status !== 'NOT_APPLICABLE' : !!evMap.get(i.id))) &&
    (!f.appr || (i.mgmtApprovalRequired && !i.mgmtApprovedAt && i.status !== 'NOT_APPLICABLE')),
  );

  const groups = new Map<string, { key: string; title: string; items: typeof rows }>();
  for (const i of rows) {
    const key = i.domainNumber !== null ? `d${i.domainNumber}` : i.kind === 'CERTIFICATE' ? 'certs' : 'other';
    const title = i.domainNumber !== null ? `${i.domainNumber} – ${i.domainName}` : i.kind === 'CERTIFICATE' ? 'External certificates' : 'ISO 27001 management system';
    if (!groups.has(key)) groups.set(key, { key, title, items: [] });
    groups.get(key)!.items.push(i);
  }
  const cur = withParams(base, { tab: 'tracker', ...sp }, {});
  const chip = (label: string, key: string, value: string) => {
    const on = f[key as keyof typeof f] === value;
    return <Link key={`${key}-${value}`} href={withParams(base, { tab: 'tracker', ...sp }, { [key]: on ? null : value, item: null })} className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ring-inset ${on ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-600 ring-slate-300 hover:bg-slate-50'}`}>{label}</Link>;
  };
  const domains = [...new Map(all.filter((i) => i.domainNumber !== null).map((i) => [i.domainNumber!, i.domainName])).entries()].sort((a, b) => a[0] - b[0]);
  const activeFilters = Object.values(f).some(Boolean);
  const itemId = one(sp.item);
  const idx = rows.findIndex((r) => r.id === itemId);
  const hrefFor = (id: string) => withParams(base, { tab: 'tracker', ...sp }, { item: id });
  const drawerItem = itemId ? all.find((i) => i.id === itemId) : undefined;

  return (
    <div>
      <FocusSlash targetId="filter-q" />
      <Flash message={one(sp.flash)} />
      <div className="mb-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-slate-500">Status</span>{ITEM_STATUSES.map((s) => chip(STATUS_LABEL[s], 'status', s))}
          <span className="ml-3 mr-1 text-xs text-slate-500">Type</span>{(['DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE'] as const).map((k) => chip(KIND_LABEL[k], 'kind', k))}
          <span className="ml-3 mr-1 text-xs text-slate-500">Quick</span>
          {chip('Overdue', 'overdue', '1')}{chip('Blocked certificates', 'blocked', '1')}{chip('Missing evidence', 'ev', 'none')}{chip('Approval pending', 'appr', '1')}
        </div>
        <form method="get" action={base} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="tab" value="tracker" />
          {(['status', 'kind', 'overdue', 'blocked', 'ev', 'appr'] as const).map((k) => f[k] && <input key={k} type="hidden" name={k} value={f[k]} />)}
          <input id="filter-q" name="q" defaultValue={f.q} dir="auto" placeholder="Filter this tracker  ( / )" aria-label="Filter this tracker" className={`${input} !w-64`} />
          <select name="domain" defaultValue={f.domain} aria-label="Domain" className={`${input} !w-56`}><option value="">All domains</option>{domains.map(([n, name]) => <option key={n} value={n}>{n} – {name}</option>)}</select>
          <select name="scope" defaultValue={f.scope} aria-label="IT scope" className={`${input} !w-32`}><option value="">All scopes</option>{Object.entries(SCOPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select name="assignee" defaultValue={f.assignee} aria-label="Assignee" className={`${input} !w-40`}><option value="">Anyone</option><option value="none">Unassigned</option>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button className={btnGhost}>Apply</button>
          {activeFilters && <Link href={`${base}?tab=tracker`} className="text-sm underline">Clear</Link>}
          <span className="ml-auto text-sm text-slate-500">{rows.length} of {all.length} items</span>
        </form>
        <form action={saveViewAction} className="flex items-center gap-2 text-xs text-slate-500">
          <input type="hidden" name="href" value={cur} /><input name="name" placeholder="Name this view" aria-label="View name" className="w-40 rounded border border-slate-300 px-2 py-0.5 text-xs" /><button className="underline">Save view</button>
        </form>
      </div>

      <form action={bulkItemsAction} className="group">
        <input type="hidden" name="returnTo" value={cur} />
        <div className="sticky top-[137px] z-10 mb-2 hidden flex-wrap items-center gap-2 rounded-md group-has-[input[name=ids]:checked]:flex border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm">
          <span className="text-slate-500">Change the ticked items:</span>
          <select name="bulk_status" aria-label="Bulk status" className="rounded border border-slate-300 py-0.5 text-xs"><option value="">Status…</option>{ITEM_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
          <select name="bulk_assigneeAdminId" aria-label="Bulk assignee" className="rounded border border-slate-300 py-0.5 text-xs"><option value="">Assignee…</option><option value="__none__">Unassigned</option>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <input type="date" name="bulk_dueDate" aria-label="Bulk due date" className="rounded border border-slate-300 py-0.5 text-xs" />
          <button className={`${btn} !py-0.5 text-xs`}>Apply to selected</button>
        </div>
        {rows.length === 0 && <p className="py-10 text-center text-sm text-slate-500">No items match these filters. <Link className="underline" href={`${base}?tab=tracker`}>Clear the filters</Link> to see all {all.length}.</p>}
        {rows.length > 0 && <p className="mb-2 text-xs text-slate-500">Tick items to change status, assignee or due date for several at once.</p>}
        {[...groups.values()].map((g) => {
          const counts = { NOT_STARTED: 0, IN_PROGRESS: 0, READY_FOR_REVIEW: 0, APPROVED: 0, NOT_APPLICABLE: 0 } as Record<ItemStatus, number>;
          for (const i of g.items) counts[i.status]++;
          const b = bucketFromCounts(counts);
          return (
            <details key={g.key} open className="mb-3 rounded-lg border border-slate-200 bg-white">
              <summary className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm font-semibold text-navy">
                <span className="flex-1">{g.title}</span><Progress value={b.readiness} className="w-24" /><span className="w-10 text-right text-xs tabular-nums text-slate-600">{Math.round(b.readiness)}%</span>
                <span className="w-16 text-right text-xs font-normal text-slate-400">{g.items.length} items</span>
              </summary>
              <table className="w-full text-sm">
                <thead><tr className="border-y border-slate-100 text-left text-xs text-slate-500">
                  <th className="w-8 px-2"><span className="sr-only">Select</span></th><th className="w-20">Ref</th><th>Requirement</th><th className="w-36">Status</th><th className="w-32">Owner</th><th className="w-28">Assignee</th><th className="w-24">Due</th><th className="w-14 text-center">Files</th>
                </tr></thead>
                <tbody>
                  {g.items.map((i) => (
                    <tr key={i.id} className={`border-b border-slate-50 hover:bg-slate-50 ${i.id === itemId ? 'bg-amber-50' : ''}`}>
                      <td className="px-2"><input type="checkbox" name="ids" value={i.id} aria-label={`Select ${i.title}`} /></td>
                      <td className="py-1 text-xs text-slate-500">{i.ref}</td>
                      <td className="py-1 pr-2">
                        <Link href={hrefFor(i.id)} className="hover:underline" dir="auto">{i.title}</Link>
                        <span className="ml-2 text-[10px] uppercase tracking-wide text-slate-400">{i.kind !== 'DOCUMENT' ? KIND_LABEL[i.kind] : ''}{i.itScope === 'OT' || i.itScope === 'IT_OT' ? ` ${SCOPE_LABEL[i.itScope]}` : ''}{i.screenshotsRequired ? ' 📷' : ''}{i.mgmtApprovalRequired && !i.mgmtApprovedAt ? ' ✍' : ''}</span>
                      </td>
                      <td><StatusSelect itemId={i.id} value={i.status} returnTo={cur} /></td>
                      <td className="truncate text-xs text-slate-500" dir="auto">{i.ownerText}</td>
                      <td className="truncate text-xs text-slate-500">{i.assigneeAdminId ? adminName.get(i.assigneeAdminId) : ''}</td>
                      <td className={`text-xs ${i.dueDate && i.dueDate.getTime() < now && i.status !== 'APPROVED' && i.status !== 'NOT_APPLICABLE' ? 'font-semibold text-red-700' : 'text-slate-500'}`}>{fmtDate(i.dueDate).replace('—', '')}</td>
                      <td className="text-center text-xs text-slate-500">{evMap.get(i.id) ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          );
        })}
      </form>
      {drawerItem && (
        <ItemDrawer
          slug={slug} client={client} engagement={engagement} item={drawerItem} cur={cur}
          closeHref={withParams(base, { tab: 'tracker', ...sp }, { item: null, flash: null })}
          prevHref={idx > 0 ? hrefFor(rows[idx - 1].id) : undefined}
          nextHref={idx >= 0 && idx < rows.length - 1 ? hrefFor(rows[idx + 1].id) : undefined}
        />
      )}
    </div>
  );
}
