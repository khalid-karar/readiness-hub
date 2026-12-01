import { and, desc, eq, gte, ilike, lte } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { Card, btnGhost, input } from '@/components/ui';
import { fmtDateTime } from '@/lib/ui';

type SP = { actor?: string; client?: string; action?: string; from?: string; to?: string };
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default async function Audit({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const db = getDb();
  const conds = [];
  if (sp.actor) conds.push(eq(schema.activityLog.actorId, sp.actor));
  if (sp.client) conds.push(eq(schema.activityLog.clientId, sp.client));
  if (sp.action) conds.push(ilike(schema.activityLog.action, `${sp.action.replace(/[\\%_]/g, '\\$&')}%`));
  if (isDate(sp.from)) conds.push(gte(schema.activityLog.createdAt, new Date(`${sp.from}T00:00:00+03:00`)));
  if (isDate(sp.to)) conds.push(lte(schema.activityLog.createdAt, new Date(`${sp.to}T23:59:59+03:00`)));
  const [rows, admins, clients] = await Promise.all([
    db.select().from(schema.activityLog).where(and(...conds)).orderBy(desc(schema.activityLog.createdAt)).limit(300),
    db.select({ id: schema.admins.id, name: schema.admins.name }).from(schema.admins),
    db.select({ id: schema.clients.id, code: schema.clients.shortCode }).from(schema.clients),
  ]);
  const an = new Map(admins.map((a) => [a.id, a.name]));
  const cn = new Map(clients.map((c) => [c.id, c.code]));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-navy">Audit log</h1>
      <form method="get" className="flex flex-wrap items-center gap-2">
        <select name="actor" defaultValue={sp.actor ?? ''} aria-label="Actor" className={`${input} !w-44`}><option value="">Any admin</option>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select name="client" defaultValue={sp.client ?? ''} aria-label="Client" className={`${input} !w-36`}><option value="">Any client</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select>
        <input name="action" defaultValue={sp.action} placeholder="Action prefix, e.g. auth." aria-label="Action" className={`${input} !w-48`} />
        <input type="date" name="from" defaultValue={sp.from} aria-label="From" className={`${input} !w-40`} /><input type="date" name="to" defaultValue={sp.to} aria-label="To" className={`${input} !w-40`} />
        <button className={btnGhost}>Filter</button>
      </form>
      <Card>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1.5">When (Riyadh)</th><th>Admin</th><th>Client</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="border-b border-slate-50 align-top">
              <td className="whitespace-nowrap py-1 pr-3 text-xs text-slate-500">{fmtDateTime(r.createdAt)}</td><td className="pr-3">{r.actorId ? an.get(r.actorId) ?? '—' : 'System'}</td>
              <td className="pr-3 text-xs">{r.clientId ? cn.get(r.clientId) : ''}</td><td className="pr-3">{r.action}</td>
              <td className="max-w-md truncate text-xs text-slate-400" title={r.diff ? JSON.stringify(r.diff) : ''}>{r.diff ? JSON.stringify(r.diff) : ''}</td>
            </tr>))}</tbody>
        </table>
      </Card>
    </div>
  );
}
