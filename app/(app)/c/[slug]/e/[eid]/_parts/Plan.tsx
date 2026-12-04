import Link from 'next/link';
import { Card, Flash, StatusBadge, btn, btnGhost, input, label } from '@/components/ui';
import { fmtDate } from '@/lib/ui';
import { VENDOR_SERVICES, VENDOR_SERVICE_LABEL } from '@/lib/library/schema';
import type { ItemStatus } from '@/lib/db/schema';
import { getEngagementPlan } from '@/lib/services/engagement-plan';
import { applyPlanDatesAction, savePlanAction } from '@/app/(app)/actions';

export default async function PlanTab({ slug, engagementId, flash }: { slug: string; engagementId: string; flash?: string }) {
  const ep = await getEngagementPlan(engagementId);
  const base = `/c/${slug}/e/${engagementId}`;
  const returnTo = `${base}?tab=plan`;
  if (!ep.available) return <Card><p className="text-sm text-slate-600">This framework has no requirements library yet, so a plan cannot be built.</p></Card>;
  const { plan, settings, options } = ep;
  const weeks = Math.ceil(plan.finishDay / 7);
  const scale = Math.max(plan.finishDay, 1);
  const who = (p: (typeof plan.entries)[number]) => p.performedBy === 'VENDOR'
    ? (p.vendorName ?? <span className="text-amber-700">{VENDOR_SERVICE_LABEL[p.vendorService!]} (no vendor: default days)</span>)
    : p.performedBy === 'CLIENT' ? 'Client' : 'Us';
  return (
    <div className="space-y-4">
      <Flash message={flash} />
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs uppercase text-slate-500">Planned finish</div><div className="text-2xl font-semibold text-navy">{fmtDate(plan.finish)}</div></div>
        <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs uppercase text-slate-500">Duration</div><div className="text-2xl font-semibold text-navy">{plan.finishDay} days</div><div className="text-xs text-slate-500">about {weeks} weeks</div></div>
        <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs uppercase text-slate-500">Track</div><div className="text-2xl font-semibold text-navy">{settings.track === 'FAST' ? 'VIP fast track' : 'Standard'}</div></div>
        <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs uppercase text-slate-500">Start</div><div className="text-2xl font-semibold text-navy">{fmtDate(ep.start)}</div>{ep.startAssumed && <div className="text-xs text-amber-700">No start date set: using today (Settings tab)</div>}</div>
      </div>
      {plan.unassigned.length > 0 && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">No vendor chosen for: {plan.unassigned.map((s) => VENDOR_SERVICE_LABEL[s]).join(', ')}. The plan uses the library&apos;s default days for these until you choose one.</p>}
      {settings.isoOperatingDays == null && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">ISO running period not confirmed by the certification body yet. The plan uses the library default; enter the confirmed days below once you have them in writing.</p>}

      <Card title="Plan settings">
        <form action={savePlanAction} className="space-y-3">
          <input type="hidden" name="engagementId" value={engagementId} /><input type="hidden" name="returnTo" value={returnTo} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className={label} htmlFor="p-track">Track</label>
              <select id="p-track" name="track" defaultValue={settings.track} className={input}><option value="STANDARD">Standard</option><option value="FAST">VIP fast track</option></select></div>
            <div><label className={label} htmlFor="p-iso">ISO running period (days)</label>
              <input id="p-iso" name="isoOperatingDays" type="number" min={0} defaultValue={settings.isoOperatingDays ?? ''} placeholder="Library default" className={input} /></div>
            <div><label className={label} htmlFor="p-isoc">Confirmed by (body, date, reference)</label>
              <input id="p-isoc" name="isoConfirmation" defaultValue={settings.isoConfirmation ?? ''} placeholder="e.g. CB email 12 Jan, ref 4471" className={input} /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">{VENDOR_SERVICES.map((s) => (
            <div key={s}><label className={label} htmlFor={`pv-${s}`}>{VENDOR_SERVICE_LABEL[s]}</label>
              <select id={`pv-${s}`} name={`vendor_${s}`} defaultValue={settings.vendors[s] ?? ''} className={input}>
                <option value="">Not chosen (library default)</option>
                {options[s].map((o) => <option key={o.vendorServiceId} value={o.vendorServiceId}>{o.vendorName} — {o.standardDays} d standard / {o.fastDays} d fast</option>)}
              </select>
              {options[s].length === 0 && <p className="mt-0.5 text-xs text-slate-500">No vendor offers this yet. <Link href="/admin/vendors" className="underline">Add one</Link>.</p>}
            </div>))}</div>
          <button className={btn}>Save plan</button>
        </form>
      </Card>

      <Card title={`Timeline (${plan.entries.length} planned steps)`} action={
        <form action={applyPlanDatesAction}><input type="hidden" name="engagementId" value={engagementId} /><input type="hidden" name="returnTo" value={returnTo} /><button className={btnGhost}>Set item due dates from plan</button></form>}>
        <p className="mb-2 text-xs text-slate-500">Critical path (any delay here moves the finish date): {plan.criticalPath.join(' → ')}. Only steps written in the requirements library are planned so far.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1">Ref</th><th>Step</th><th>Done by</th><th>Start</th><th>Finish</th><th className="w-[30%]">Timeline</th><th>Status</th></tr></thead>
            <tbody>{plan.entries.map((p) => {
              const item = ep.items.get(p.ref);
              return (
                <tr key={p.ref} className={`border-b border-slate-100 ${p.critical ? 'bg-amber-50/60' : ''}`}>
                  <td className="whitespace-nowrap py-1.5 pr-2 text-xs font-semibold text-navy">{p.ref}</td>
                  <td>{item ? <Link className="hover:underline" href={`${base}?tab=tracker&item=${item.id}`}>{p.title}</Link> : p.title}{p.critical && <span className="ml-1 text-[10px] font-semibold uppercase text-amber-700">critical</span>}</td>
                  <td className="text-xs">{who(p)}</td>
                  <td className="whitespace-nowrap text-xs">{fmtDate(p.start)}</td><td className="whitespace-nowrap text-xs">{fmtDate(p.end)}</td>
                  <td><div className="relative h-2.5 rounded bg-slate-100" title={`${p.durationDays} days`}><div className={`absolute h-2.5 rounded ${p.critical ? 'bg-amber-500' : 'bg-navy/70'}`} style={{ left: `${(p.startDay / scale) * 100}%`, width: `${Math.max((p.durationDays / scale) * 100, 1)}%` }} /></div></td>
                  <td>{item ? <StatusBadge status={item.status as ItemStatus} /> : <span className="text-xs text-slate-400">Added step</span>}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
