'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { TASK_STATUSES, type TaskStatus } from '@/lib/constants';
import { setTaskStatusAction } from '@/app/(app)/actions';

const LABEL: Record<TaskStatus, string> = { TODO: 'To do', DOING: 'Doing', BLOCKED: 'Blocked', DONE: 'Done' };

export default function TaskStatusSelect({ taskId, value, returnTo }: { taskId: string; value: TaskStatus; returnTo: string }) {
  const [v, setV] = useState(value);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select aria-label="Task status" value={v} disabled={pending} className="rounded-md border border-slate-300 py-0.5 text-xs"
      onChange={(e) => { const next = e.target.value as TaskStatus; const prev = v; setV(next); start(async () => { const r = await setTaskStatusAction(taskId, next, returnTo); if (!r.ok) setV(prev); else router.refresh(); }); }}>
      {TASK_STATUSES.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
    </select>
  );
}
