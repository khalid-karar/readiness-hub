import Link from 'next/link';
import { and, desc, eq, ne } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { listAdmins } from '@/lib/queries';
import TaskBoard from '@/components/TaskList';

export default async function AllTasks({ searchParams }: { searchParams: Promise<{ who?: string; done?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const mine = sp.who !== 'all';
  const conds = [ne(schema.clients.status, 'ARCHIVED')];
  if (mine) conds.push(eq(schema.tasks.assigneeAdminId, me.id));
  if (sp.done !== '1') conds.push(ne(schema.tasks.status, 'DONE'));
  const [rows, admins] = await Promise.all([
    getDb().select({ t: schema.tasks, code: schema.clients.shortCode, slug: schema.clients.slug }).from(schema.tasks)
      .innerJoin(schema.clients, eq(schema.clients.id, schema.tasks.clientId)).where(and(...conds)).orderBy(desc(schema.tasks.updatedAt)).limit(300),
    listAdmins(),
  ]);
  const name = new Map(admins.map((a) => [a.id, a.name]));
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <h1 className="text-xl font-semibold text-navy">{mine ? 'My tasks' : 'All tasks'}</h1>
        <Link className="text-sm underline" href={mine ? '/tasks?who=all' : '/tasks'}>{mine ? 'Show everyone’s' : 'Show mine'}</Link>
        <Link className="text-sm underline" href={`/tasks?${new URLSearchParams({ ...(mine ? {} : { who: 'all' }), ...(sp.done === '1' ? {} : { done: '1' }) })}`}>{sp.done === '1' ? 'Hide done' : 'Show done'}</Link>
      </div>
      <TaskBoard returnTo="/tasks" rows={rows.map((r) => ({ t: r.t, clientCode: r.code, slug: r.slug, assignee: r.t.assigneeAdminId ? name.get(r.t.assigneeAdminId) : undefined }))} />
    </div>
  );
}
