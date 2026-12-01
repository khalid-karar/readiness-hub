import Link from 'next/link';
import type { schema } from '@/lib/db';
import { TASK_STATUSES } from '@/lib/db/schema';
import { fmtDate } from '@/lib/ui';
import TaskStatusSelect from '@/components/TaskStatusSelect';

type Row = { t: typeof schema.tasks.$inferSelect; clientCode: string; slug: string; assignee?: string };
const COL: Record<string, string> = { TODO: 'To do', DOING: 'Doing', BLOCKED: 'Blocked', DONE: 'Done' };

export default function TaskBoard({ rows, returnTo, showClient = true }: { rows: Row[]; returnTo: string; showClient?: boolean }) {
  const now = Date.now();
  return (
    <div className="grid gap-3 md:grid-cols-4">
      {TASK_STATUSES.map((s) => (
        <section key={s} aria-label={COL[s]} className="rounded-lg bg-slate-100 p-2">
          <h3 className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-500"><span>{COL[s]}</span><span>{rows.filter((r) => r.t.status === s).length}</span></h3>
          <ul className="space-y-2">
            {rows.filter((r) => r.t.status === s).map(({ t, clientCode, slug, assignee }) => (
              <li key={t.id} id={`task-${t.id}`} className="rounded-md border border-slate-200 bg-white p-2 text-sm">
                <div dir="auto">{t.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  {showClient && <Link href={`/c/${slug}/tasks`} className="rounded bg-navy px-1 text-[10px] text-white">{clientCode}</Link>}
                  {assignee && <span>{assignee}</span>}
                  <span className={t.dueDate && t.dueDate.getTime() < now && t.status !== 'DONE' ? 'font-semibold text-red-700' : ''}>{fmtDate(t.dueDate)}</span>
                  <span className="ml-auto"><TaskStatusSelect taskId={t.id} value={t.status} returnTo={returnTo} /></span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
