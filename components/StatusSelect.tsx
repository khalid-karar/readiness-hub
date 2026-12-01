'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ITEM_STATUSES, type ItemStatus } from '@/lib/constants';
import { STATUS_CLASS, STATUS_LABEL } from '@/lib/ui';
import { setItemStatusAction } from '@/app/(app)/actions';

export default function StatusSelect({ itemId, value, returnTo }: { itemId: string; value: ItemStatus; returnTo: string }) {
  const [v, setV] = useState(value);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Status"
      value={v}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as ItemStatus;
        const prev = v;
        setV(next);
        start(async () => { const r = await setItemStatusAction(itemId, next, returnTo); if (!r.ok) setV(prev); else router.refresh(); });
      }}
      className={`rounded-full border-0 py-0.5 pl-2 pr-6 text-xs font-medium ring-1 ring-inset ${STATUS_CLASS[v]} ${pending ? 'opacity-60' : ''}`}
    >
      {ITEM_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
    </select>
  );
}
