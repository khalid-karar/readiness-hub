'use client';
import { useActionState } from 'react';
import { importFrameworkAction, type ImportState } from '@/app/(app)/actions';
import { btn, btnGhost, input, label } from '@/components/ui';

export default function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importFrameworkAction, { stage: 'idle' });
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className={label} htmlFor="code">Code</label><input id="code" name="code" required placeholder="NCA-ECC-2" className={input} /></div>
        <div><label className={label} htmlFor="name">Name</label><input id="name" name="name" required placeholder="NCA ECC-2:2024" className={input} /></div>
        <div><label className={label} htmlFor="version">Version</label><input id="version" name="version" required placeholder="2024" className={input} /></div>
      </div>
      <div>
        <label className={label} htmlFor="file">Excel workbook (same sheets and headers as the KSIA tracker)</label>
        <input id="file" name="file" type="file" accept=".xlsx" required className="block w-full text-sm" />
      </div>
      <div className="flex gap-2">
        <button name="intent" value="preview" className={btnGhost} disabled={pending}>Preview</button>
        <button name="intent" value="commit" className={btn} disabled={pending}>Import</button>
      </div>
      {state.stage === 'error' && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.message}</p>}
      {(state.stage === 'preview' || state.stage === 'done') && state.counts && (
        <div className="rounded-md bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
          <p className="font-medium text-navy">{state.stage === 'done' ? `Imported (${state.created} new, ${state.updated} updated)` : 'Preview: nothing imported yet'}</p>
          <p className="mt-1">{state.counts.domains} domains · {state.counts.documents} documents · {state.counts.certificates} certificates · {state.counts.evidence} technical evidence items</p>
          {state.warnings?.length ? <ul className="mt-2 list-disc pl-5 text-amber-800">{state.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : <p className="mt-1 text-green-700">No warnings.</p>}
        </div>
      )}
    </form>
  );
}
