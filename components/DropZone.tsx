'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = { clientId: string; engagementId?: string; itemId?: string; documentId?: string; label?: string; compact?: boolean };

export default function DropZone({ clientId, engagementId, itemId, documentId, label = 'Drop a file here or click to upload', compact }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; msg?: string }>({ kind: 'idle' });
  const [over, setOver] = useState(false);

  async function send(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setState({ kind: 'busy', msg: `Uploading ${list.length} file${list.length > 1 ? 's' : ''}…` });
    const errors: string[] = [];
    for (const f of list) {
      const fd = new FormData();
      fd.set('file', f);
      fd.set('clientId', clientId);
      if (engagementId) fd.set('engagementId', engagementId);
      if (itemId) fd.set('itemId', itemId);
      if (documentId) fd.set('documentId', documentId);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) errors.push(`${f.name}: ${json.error ?? 'upload failed'}`);
    }
    setState(errors.length ? { kind: 'error', msg: errors.join(' · ') } : { kind: 'ok', msg: 'Uploaded.' });
    router.refresh();
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') input.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}
        className={`cursor-pointer rounded-md border-2 border-dashed text-center text-sm text-slate-500 ${compact ? 'px-3 py-2' : 'px-4 py-6'} ${over ? 'border-gold bg-amber-50' : 'border-slate-300 hover:border-slate-400'}`}
      >
        {label}
        <input ref={input} type="file" multiple hidden data-testid="file-input" onChange={(e) => e.target.files && send(e.target.files)} />
      </div>
      {state.kind !== 'idle' && <p role="status" className={`mt-1 text-xs ${state.kind === 'error' ? 'text-red-700' : 'text-slate-600'}`}>{state.msg}</p>}
    </div>
  );
}
