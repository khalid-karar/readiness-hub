import { desc } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { Card, Flash, btn, btnGhost, input, label } from '@/components/ui';
import { fmtDateTime } from '@/lib/ui';
import { createAdminAction, deactivateAdminAction, reactivateAdminAction, signOutEverywhereAction } from '../../actions';

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ flash?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const admins = await getDb().select().from(schema.admins).orderBy(desc(schema.admins.isActive), schema.admins.name);
  const by = new Map(admins.map((a) => [a.id, a.name]));
  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-xl font-semibold text-navy">Admins</h1>
      <Flash message={sp.flash} />
      <Card>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1.5">Name</th><th>Email</th><th>Status</th><th>Last sign-in</th><th>Added by</th><th /></tr></thead>
          <tbody>{admins.map((a) => (
            <tr key={a.id} className="border-b border-slate-100">
              <td className="py-1.5">{a.name}{a.id === me.id && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td><td>{a.email}</td>
              <td className={a.isActive ? 'text-green-700' : 'text-slate-400'}>{a.isActive ? 'Active' : 'Deactivated'}</td>
              <td className="text-xs text-slate-500">{fmtDateTime(a.lastLoginAt)}</td><td className="text-xs text-slate-500">{a.createdById ? by.get(a.createdById) : '—'}</td>
              <td className="text-right">
                {a.id !== me.id && (a.isActive
                  ? <form action={deactivateAdminAction}><input type="hidden" name="id" value={a.id} /><button className="text-xs text-red-700 underline">Deactivate</button></form>
                  : <form action={reactivateAdminAction}><input type="hidden" name="id" value={a.id} /><button className="text-xs underline">Reactivate</button></form>)}
              </td>
            </tr>))}</tbody>
        </table>
      </Card>
      <Card title="Add an admin">
        <form action={createAdminAction} className="grid gap-3 sm:grid-cols-3">
          <div><label className={label} htmlFor="an">Name</label><input id="an" name="name" required className={input} /></div>
          <div><label className={label} htmlFor="ae">Email</label><input id="ae" name="email" type="email" required className={input} /></div>
          <div className="flex items-end"><button className={btn}>Add admin</button></div>
        </form>
        <p className="mt-2 text-xs text-slate-500">They sign in with a one-time code sent to this address. Every admin has the same access.</p>
      </Card>
      <form action={signOutEverywhereAction}><button className={btnGhost}>Sign out all my sessions</button></form>
    </div>
  );
}
