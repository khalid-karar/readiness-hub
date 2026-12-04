'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { btn } from '@/components/ui';
import { setItemStatusAction } from '@/app/(app)/actions';

export type StepState = { evidence: boolean; checklist: boolean; ready: boolean; approved: boolean; hasChecklist: boolean; startedByMe: boolean; status: string };

/** Evidence → Checklist → Ready → Approve, with one button for the next allowed move. */
export default function ItemStepBar({ itemId, returnTo, s }: { itemId: string; returnTo: string; s: StepState }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const na = s.status === 'NOT_APPLICABLE';
  const steps = [
    { label: 'Evidence', done: s.evidence },
    ...(s.hasChecklist ? [{ label: 'Checklist', done: s.checklist }] : []),
    { label: 'Ready for review', done: s.ready || s.approved },
    { label: 'Approved', done: s.approved },
  ];
  const current = steps.findIndex((x) => !x.done);

  let action: { label: string; to: string; disabled?: string } | null = null;
  if (!na && !s.approved) {
    if (s.ready) action = { label: 'Approve', to: 'APPROVED' };
    else if (!s.evidence) action = { label: 'Mark ready for review', to: 'READY_FOR_REVIEW', disabled: 'Attach evidence first' };
    else if (s.hasChecklist && !s.checklist) action = { label: 'Mark ready for review', to: 'READY_FOR_REVIEW', disabled: 'Tick every criterion first' };
    else action = { label: 'Mark ready for review', to: 'READY_FOR_REVIEW' };
  }
  const go = (to: string) => { setErr(null); start(async () => { const r = await setItemStatusAction(itemId, to, returnTo); if (!r.ok) setErr(r.error ?? 'Could not change status'); else router.refresh(); }); };

  return (
    <div className="space-y-2" aria-label="Progress of this item">
      {na ? <p className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">Not applicable. Change the status under Advanced to bring it back.</p> : (
        <ol className="flex flex-wrap items-center gap-1 text-xs">
          {steps.map((x, i) => (
            <li key={x.label} aria-current={i === current ? 'step' : undefined} className={`flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${x.done ? 'bg-green-100 text-green-800' : i === current ? 'bg-navy text-white' : 'bg-slate-100 text-slate-500'}`}>
              <span aria-hidden>{x.done ? '✓' : i + 1}</span>{x.label}
            </li>
          ))}
        </ol>
      )}
      {action && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} disabled={pending || !!action.disabled} onClick={() => go(action!.to)}>{pending ? 'Working…' : action.label}</button>
          {action.disabled && <span className="text-xs text-slate-500">{action.disabled}</span>}
          {action.to === 'APPROVED' && <span className="text-xs text-slate-500">A different person than the one who marked it ready.</span>}
        </div>
      )}
      {err && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-800 ring-1 ring-red-200">{err}</p>}
    </div>
  );
}
