'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setItemCheckAction } from '@/app/(app)/actions';

export default function CriterionCheck({ itemId, index, text, checked, locked }: { itemId: string; index: number; text: string; checked: boolean; locked: boolean }) {
  const [v, setV] = useState(checked);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const id = `crit-${itemId}-${index}`;
  return (
    <li className="flex items-start gap-2">
      <input id={id} type="checkbox" className="mt-1" checked={v} disabled={locked || pending}
        onChange={(e) => {
          const next = e.target.checked; setV(next); setErr(null);
          start(async () => { const r = await setItemCheckAction(itemId, index, next); if (!r.ok) { setV(!next); setErr(r.error ?? 'Could not save'); } else router.refresh(); });
        }} />
      <label htmlFor={id} className={`text-sm ${v ? 'text-slate-500' : ''}`}>{text}{err && <span className="ml-1 text-xs text-red-700">{err}</span>}</label>
    </li>
  );
}
