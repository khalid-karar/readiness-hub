import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { PRIORITIES } from '@/lib/db/schema';
import { requireAdmin } from '@/lib/session';
import { getClientBySlug, listAdmins, listEngagements } from '@/lib/queries';
import { Card, Flash, btn, input, label } from '@/components/ui';
import TaskBoard from '@/components/TaskList';
import { createTaskAction } from '@/app/(app)/actions';

export default async function ClientTasks({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ flash?: string }> }) {
  await requireAdmin();
  const { slug } = await params;
  const sp = await searchParams;
  const client = await getClientBySlug(slug);
  const [tasks, admins, engs] = await Promise.all([
    getDb().select().from(schema.tasks).where(eq(schema.tasks.clientId, client.id)).orderBy(desc(schema.tasks.updatedAt)),
    listAdmins(), listEngagements(client.id),
  ]);
  const name = new Map(admins.map((a) => [a.id, a.name]));
  const back = `/c/${slug}/tasks`;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><Link href={`/c/${slug}`} className="text-sm underline">← {client.name}</Link><h1 className="text-xl font-semibold text-navy">Tasks</h1></div>
      <Flash message={sp.flash} />
      <Card title="New task">
        <form action={createTaskAction} className="grid gap-3 sm:grid-cols-6">
          <input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={back} />
          <div className="sm:col-span-3"><label className={label} htmlFor="tt">Title</label><input id="tt" name="title" required dir="auto" className={input} /></div>
          <div className="sm:col-span-1"><label className={label} htmlFor="ta">Assignee</label><select id="ta" name="assigneeAdminId" className={input}><option value="">Unassigned</option>{admins.filter((a) => a.isActive).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div className="sm:col-span-1"><label className={label} htmlFor="tp">Priority</label><select id="tp" name="priority" defaultValue="MEDIUM" className={input}>{PRIORITIES.map((p) => <option key={p} value={p}>{p.toLowerCase()}</option>)}</select></div>
          <div className="sm:col-span-1"><label className={label} htmlFor="td">Due</label><input id="td" type="date" name="dueDate" className={input} /></div>
          {engs.length > 0 && <div className="sm:col-span-3"><label className={label} htmlFor="te">Engagement (optional)</label><select id="te" name="engagementId" className={input}><option value="">None</option>{engs.map(({ e }) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>}
          <div className="sm:col-span-6"><button className={btn}>Add task</button></div>
        </form>
      </Card>
      <TaskBoard showClient={false} returnTo={back} rows={tasks.map((t) => ({ t, clientCode: client.shortCode, slug, assignee: t.assigneeAdminId ? name.get(t.assigneeAdminId) : undefined }))} />
    </div>
  );
}
