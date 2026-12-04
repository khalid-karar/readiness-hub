'use client';
import { useActionState, useRef, useState } from 'react';
import { btn, btnGhost, input, label } from '@/components/ui';
import { startEngagementAction } from '@/app/(app)/actions';
import { VENDOR_SERVICES, VENDOR_SERVICE_LABEL, type VendorService } from '@/lib/library/schema';

type Opt = { vendorServiceId: string; vendorName: string; standardDays: number; fastDays: number };
type Props = {
  clients: { id: string; name: string; shortCode: string }[];
  frameworks: { id: string; name: string }[];
  options: Record<VendorService, Opt[]>;
  preselectedClientId?: string;
};

const STEPS = ['Client', 'Dates', 'Scope', 'Track and vendors'] as const;

export default function EngagementWizard({ clients, frameworks, options, preselectedClientId }: Props) {
  const [state, action, pending] = useActionState(startEngagementAction, null);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<'existing' | 'new'>(clients.length && preselectedClientId !== 'new' ? 'existing' : 'new');
  const [track, setTrack] = useState<'STANDARD' | 'FAST'>('FAST');
  const form = useRef<HTMLFormElement>(null);

  /** Browser validation for the fields on the current step only. */
  const next = () => {
    const sec = form.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    const fields = sec ? [...sec.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')] : [];
    for (const el of fields) if (!el.checkValidity()) { el.reportValidity(); return; }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };
  const show = (i: number) => (step === i ? '' : 'hidden');
  const fw = frameworks.find((f) => /KSIA/i.test(f.name)) ?? frameworks[0];

  return (
    <form ref={form} action={action} className="space-y-5" onKeyDown={(e) => { if (e.key === 'Enter' && step < STEPS.length - 1 && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); next(); } }}>
      <ol className="flex flex-wrap gap-2" aria-label="Steps">
        {[...STEPS, 'Preview and baseline'].map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${i === step ? 'bg-navy text-white' : i < step ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-500'}`}>
            <span>{i < step ? '✓' : i + 1}</span>{s}
          </li>
        ))}
      </ol>
      {state?.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">{state.error}</p>}

      <section data-step={0} className={`space-y-3 ${show(0)}`}>
        <input type="hidden" name="clientMode" value={mode} />
        {clients.length > 0 && (
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={mode === 'existing'} onChange={() => setMode('existing')} /> Existing client</label>
            <label className="flex items-center gap-2"><input type="radio" checked={mode === 'new'} onChange={() => setMode('new')} /> New client</label>
          </div>
        )}
        {mode === 'existing' ? (
          <div><label className={label} htmlFor="w-client">Client</label>
            <select id="w-client" name="clientId" required defaultValue={preselectedClientId && preselectedClientId !== 'new' ? preselectedClientId : ''} className={input}>
              <option value="" disabled>Choose a client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.shortCode})</option>)}
            </select></div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={label} htmlFor="w-cname">Client name</label><input id="w-cname" name="clientName" required maxLength={120} className={input} /></div>
            <div><label className={label} htmlFor="w-cnamear">Arabic name (optional)</label><input id="w-cnamear" name="clientNameAr" dir="rtl" maxLength={120} className={input} /></div>
            <div><label className={label} htmlFor="w-code">Short code</label><input id="w-code" name="shortCode" required pattern="[A-Za-z0-9]{2,6}" title="2-6 letters or digits" className={input} /></div>
            <div><label className={label} htmlFor="w-sector">Sector (optional)</label><input id="w-sector" name="sector" maxLength={80} className={input} /></div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="w-fw">Framework</label>
            <select id="w-fw" name="frameworkId" required defaultValue={fw?.id ?? ''} className={input}>
              {frameworks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></div>
          <div><label className={label} htmlFor="w-ename">Engagement name</label><input id="w-ename" name="engagementName" required maxLength={120} placeholder={`Level 3 – ${new Date().getFullYear() + 1}`} className={input} /></div>
        </div>
      </section>

      <section data-step={1} className={`space-y-3 ${show(1)}`}>
        <p className="text-sm text-slate-600">The plan counts from the start date. The target and audit dates are what you promise the client; the preview tells you if the plan fits.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="w-start">Start date</label><input id="w-start" type="date" name="startDate" required defaultValue={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date())} className={input} /></div>
          <div><label className={label} htmlFor="w-target">Readiness target (optional)</label><input id="w-target" type="date" name="targetDate" className={input} /></div>
          <div><label className={label} htmlFor="w-audit">External audit date (optional)</label><input id="w-audit" type="date" name="auditDate" className={input} /></div>
          <div><label className={label} htmlFor="w-body">Certification body (optional)</label><input id="w-body" name="certificationBody" maxLength={120} className={input} /></div>
        </div>
      </section>

      <section data-step={2} className={`space-y-3 ${show(2)}`}>
        <p className="text-sm text-slate-600">Tick what does not apply to this client. Those requirements start as Not applicable, with the reason recorded; you can change any of them later.</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="noOt" className="mt-1" /><span><b>No operational technology (OT)</b><br /><span className="text-slate-500">No industrial control systems, SCADA or plant equipment. Domain 21 becomes Not applicable.</span></span></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="noDevelopment" className="mt-1" /><span><b>No in-house software development</b><br /><span className="text-slate-500">The client builds no software of its own. Controls 16.1–16.7 become Not applicable; 16.8 (mobile code) still applies.</span></span></label>
      </section>

      <section data-step={3} className={`space-y-3 ${show(3)}`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={label} htmlFor="w-track">Track</label>
            <select id="w-track" name="track" value={track} onChange={(e) => setTrack(e.target.value as 'STANDARD' | 'FAST')} className={input}>
              <option value="FAST">VIP fast track</option><option value="STANDARD">Standard</option>
            </select></div>
          <div><label className={label} htmlFor="w-iso">ISO running period in days (optional)</label><input id="w-iso" name="isoOperatingDays" type="number" min={0} max={365} placeholder="Library default until confirmed" className={input} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {VENDOR_SERVICES.map((s) => (
            <div key={s}><label className={label} htmlFor={`wv-${s}`}>{VENDOR_SERVICE_LABEL[s]}</label>
              <select id={`wv-${s}`} name={`vendor_${s}`} defaultValue={options[s][0]?.vendorServiceId ?? ''} className={input}>
                <option value="">Decide later (library default days)</option>
                {options[s].map((o) => <option key={o.vendorServiceId} value={o.vendorServiceId}>{o.vendorName}: {track === 'FAST' ? o.fastDays : o.standardDays} days</option>)}
              </select></div>
          ))}
        </div>
      </section>

      <div className="flex gap-2 border-t border-slate-200 pt-4">
        {step > 0 && <button key="back" type="button" className={btnGhost} onClick={() => setStep((s) => s - 1)}>Back</button>}
        {step < STEPS.length - 1
          ? <button key="next" type="button" className={btn} onClick={next}>Next</button>
          : <button key="create" type="submit" className={btn} disabled={pending}>{pending ? 'Creating…' : 'Create and preview the plan'}</button>}
      </div>
    </form>
  );
}
