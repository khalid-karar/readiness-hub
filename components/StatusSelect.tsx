'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ITEM_STATUSES, type ItemStatus } from '@/lib/constants';
import { STATUS_CLASS, STATUS_LABEL } from '@/lib/ui';
import { setItemStatusAction } from '@/app/(app)/actions';

export default function StatusSelect({ itemId, value, returnTo }: { itemId: string; value: ItemStatus; returnTo: string }) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col">
    <select
      aria-label="Status"
      value={v}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as ItemStatus;
        const prev = v;
        setV(next);
        setErr(null);
        start(async () => { const r = await setItemStatusAction(itemId, next, returnTo); if (!r.ok) { setV(prev); setErr(r.error ?? 'Could not change status'); } else router.refresh(); });
      }}
      className={`rounded-full border-0 py-0.5 pl-2 pr-6 text-xs font-medium ring-1 ring-inset ${STATUS_CLASS[v]} ${pending ? 'opacity-60' : ''}`}
    >
      {ITEM_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
    </select>
    {err && <span role="alert" className="mt-0.5 max-w-[16rem] text-[11px] leading-tight text-red-700">{err}</span>}
    </span>
  );
}
