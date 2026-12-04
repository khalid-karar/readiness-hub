'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Hit = { type?: string; id: string; title: string; subtitle: string; clientCode: string; href: string };
type Payload = { groups?: Record<string, Hit[]>; scopedTo?: string | null; pinned?: Hit[]; recent?: Hit[] };

const LABEL: Record<string, string> = { client: 'Clients', engagement: 'Engagements', item: 'Requirements', document: 'Documents', task: 'Tasks', pinned: 'Pinned', recent: 'Recent' };
const NAV: Hit[] = [
  { id: 'n1', title: 'Home', subtitle: 'Today: what needs attention', clientCode: '', href: '/' },
  { id: 'n2', title: 'All clients', subtitle: 'Go to', clientCode: '', href: '/clients' },
  { id: 'n3', title: 'All documents', subtitle: 'Go to', clientCode: '', href: '/documents' },
  { id: 'n4', title: 'All tasks', subtitle: 'Go to', clientCode: '', href: '/tasks' },
];

export default function Palette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [data, setData] = useState<Payload>({});
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === 'Escape') setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('rh:palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('rh:palette', onOpen); };
  }, []);

  useEffect(() => { if (open) { setQ(''); setActive(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);

  useEffect(() => {
    if (!open) return;
    const my = ++seq.current;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      if (res.ok && my === seq.current) { setData(await res.json()); setActive(0); }
    }, q ? 120 : 0);
    return () => clearTimeout(t);
  }, [q, open]);

  const sections = useMemo(() => {
    const out: { key: string; hits: Hit[] }[] = [];
    if (q.trim()) {
      for (const k of ['client', 'engagement', 'item', 'document', 'task']) if (data.groups?.[k]?.length) out.push({ key: k, hits: data.groups[k] });
    } else {
      if (data.pinned?.length) out.push({ key: 'pinned', hits: data.pinned });
      if (data.recent?.length) out.push({ key: 'recent', hits: data.recent });
      out.push({ key: 'nav', hits: NAV });
    }
    return out;
  }, [data, q]);
  const flat = sections.flatMap((s) => s.hits);

  const go = (h: Hit, newTab: boolean) => {
    setOpen(false);
    if (newTab) window.open(h.href, '_blank'); else router.push(h.href);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 pt-24" onMouseDown={() => setOpen(false)}>
      <div role="dialog" aria-label="Search" className="w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, flat.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter' && flat[active]) { e.preventDefault(); go(flat[active], e.ctrlKey || e.metaKey); }
          }}
          placeholder="Search clients, requirements, documents, tasks…  (try “acme mfa”, “d: policy”, “t: siem”)"
          aria-label="Search"
          dir="auto"
          className="w-full border-b border-slate-200 px-4 py-3.5 text-base outline-none"
        />
        {data.scopedTo && q.trim() && <div className="bg-amber-50 px-4 py-1 text-xs text-amber-800">Scoped to client {data.scopedTo}</div>}
        <div className="max-h-96 overflow-y-auto p-2">
          {q.trim() && !flat.length && <p className="p-4 text-sm text-slate-500">No results.</p>}
          {sections.map((s) => (
            <div key={s.key} className="mb-1">
              <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{LABEL[s.key] ?? 'Go to'}</div>
              {s.hits.map((h) => {
                const i = flat.indexOf(h);
                return (
                  <button
                    key={`${s.key}-${h.id}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={(e) => go(h, e.ctrlKey || e.metaKey)}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${i === active ? 'bg-slate-100' : ''}`}
                  >
                    {h.clientCode && <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-semibold text-white">{h.clientCode}</span>}
                    <span className="min-w-0 flex-1 truncate" dir="auto">{h.title}</span>
                    <span className="shrink-0 text-xs text-slate-400">{h.subtitle}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex gap-4 border-t border-slate-100 px-4 py-1.5 text-xs text-slate-400">
          <span>↑↓ move</span><span>Enter open</span><span>Ctrl+Enter new tab</span><span>Esc close</span>
        </div>
      </div>
    </div>
  );
}
