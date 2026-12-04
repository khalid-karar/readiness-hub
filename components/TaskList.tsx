import Link from 'next/link';
import type { schema } from '@/lib/db';
import { TASK_STATUSES } from '@/lib/db/schema';
import { fmtDate } from '@/lib/ui';
import TaskStatusSelect from '@/components/TaskStatusSelect';
import StatusSelect from '@/components/StatusSelect';
import type { ItemStatus } from '@/lib/constants';

/** A requirement (tracker item) assigned to someone, shown on the same board as manual tasks. */
export type ReqRow = { id: string; title: string; status: ItemStatus; dueDate: Date | null; clientCode: string; href: string; ref: string | null; assignee?: string };
const REQ_COLUMN: Record<ItemStatus, string> = { NOT_STARTED: 'TODO', IN_PROGRESS: 'DOING', READY_FOR_REVIEW: 'DOING', APPROVED: 'DONE', NOT_APPLICABLE: 'DONE' };

type Row = { t: typeof schema.tasks.$inferSelect; clientCode: string; slug: string; assignee?: string };
const COL: Record<string, string> = { TODO: 'To do', DOING: 'Doing', BLOCKED: 'Blocked', DONE: 'Done' };

export default function TaskBoard({ rows, reqs = [], returnTo, showClient = true }: { rows: Row[]; reqs?: ReqRow[]; returnTo: string; showClient?: boolean }) {
  const now = Date.now();
  const due = (d: Date | null) => (d ? d.getTime() : Number.MAX_SAFE_INTEGER);
  return (
    <div className="grid gap-3 md:grid-cols-4">
      {TASK_STATUSES.map((s) => (
        <section key={s} aria-label={COL[s]} className="rounded-lg bg-slate-100 p-2">
          <h3 className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-500"><span>{COL[s]}</span><span>{rows.filter((r) => r.t.status === s).length + reqs.filter((r) => REQ_COLUMN[r.status] === s).length}</span></h3>
          <ul className="space-y-2">
            {reqs.filter((r) => REQ_COLUMN[r.status] === s).sort((a, b) => due(a.dueDate) - due(b.dueDate)).map((r) => (
              <li key={`req-${r.id}`} className="rounded-md border border-slate-200 border-l-4 border-l-amber-500 bg-white p-2 text-sm">
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">Requirement{r.ref ? ` · ${r.ref}` : ''}{r.status === 'READY_FOR_REVIEW' ? ' · waiting for approval' : ''}</div>
                <Link href={r.href} className="hover:underline" dir="auto">{r.title}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  {showClient && <span className="rounded bg-navy px-1 text-[10px] text-white">{r.clientCode}</span>}
                  {r.assignee && <span>{r.assignee}</span>}
                  <span className={r.dueDate && r.dueDate.getTime() < now && REQ_COLUMN[r.status] !== 'DONE' ? 'font-semibold text-red-700' : ''}>{fmtDate(r.dueDate)}</span>
                  <span className="ml-auto"><StatusSelect itemId={r.id} value={r.status} returnTo={returnTo} /></span>
                </div>
              </li>
            ))}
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
