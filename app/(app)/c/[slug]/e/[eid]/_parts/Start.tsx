import Link from 'next/link';
import type { schema } from '@/lib/db';
import { Card, Flash, btn, btnGhost } from '@/components/ui';
import { fmtDate } from '@/lib/ui';
import { VENDOR_SERVICE_LABEL } from '@/lib/library/schema';
import { getEngagementPlan } from '@/lib/services/engagement-plan';
import { confirmStartAction } from '@/app/(app)/actions';

/** Last wizard step: show what the plan promises and lock it. */
export default async function StartTab({ slug, engagement, flash }: { slug: string; engagement: typeof schema.engagements.$inferSelect; flash?: string }) {
  const ep = await getEngagementPlan(engagement.id);
  const base = `/c/${slug}/e/${engagement.id}`;
  if (!ep.available) return <Card><p className="text-sm text-slate-600">This framework has no requirements library yet, so no plan can be built.</p></Card>;
  const { plan, settings } = ep;
  const finish = plan.finish;
  const target = engagement.targetDate, audit = engagement.auditDate;
  const days = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 86_400_000);
  const overTarget = target ? days(finish, target) : null;
  const overAudit = audit ? days(finish, audit) : null;
  const locked = !!settings.baseline;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Flash message={flash} />
      <ol className="flex flex-wrap gap-2 text-xs font-medium" aria-label="Steps">
        {['Client', 'Dates', 'Scope', 'Track and vendors', 'Preview and baseline'].map((s, i) => (
          <li key={s} className={`rounded-full px-3 py-1 ${i === 4 ? 'bg-navy text-white' : 'bg-green-100 text-green-800'}`}>{i === 4 ? i + 1 : '✓'} {s}</li>
        ))}
      </ol>
      <Card title="What this plan promises">
        <div className="grid gap-3 sm:grid-cols-4">
          <div><div className="text-xs uppercase text-slate-500">Start</div><div className="text-xl font-semibold text-navy">{fmtDate(ep.start)}</div></div>
          <div><div className="text-xs uppercase text-slate-500">Finish</div><div className="text-xl font-semibold text-navy">{fmtDate(finish)}</div></div>
          <div><div className="text-xs uppercase text-slate-500">Duration</div><div className="text-xl font-semibold text-navy">{plan.finishDay} days</div><div className="text-xs text-slate-500">about {Math.ceil(plan.finishDay / 7)} weeks</div></div>
          <div><div className="text-xs uppercase text-slate-500">Track</div><div className="text-xl font-semibold text-navy">{settings.track === 'FAST' ? 'VIP fast track' : 'Standard'}</div></div>
        </div>
        {target && <p className={`mt-3 rounded-md px-3 py-2 text-sm ring-1 ${overTarget! > 0 ? 'bg-red-50 text-red-800 ring-red-200' : 'bg-green-50 text-green-800 ring-green-200'}`}>
          {overTarget! > 0 ? `The plan finishes ${overTarget} day(s) after the readiness target of ${fmtDate(target)}. Change the track, vendors or dates before you promise this.` : `The plan finishes ${-overTarget!} day(s) before the readiness target of ${fmtDate(target)}.`}</p>}
        {audit && overAudit! > 0 && <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">The plan finishes after the external audit date of {fmtDate(audit)}.</p>}
        {plan.unassigned.length > 0 && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">No vendor chosen yet for: {plan.unassigned.map((s) => VENDOR_SERVICE_LABEL[s]).join(', ')}. The plan uses default days for these.</p>}
        {settings.isoOperatingDays == null && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">The ISO running period is not confirmed with the certification body yet. The plan uses the library default.</p>}
      </Card>
      <Card title="Critical path">
        <ol className="list-decimal space-y-1 pl-5 text-sm">{plan.criticalPath.slice(0, 8).map((r) => {
          const e = plan.entries.find((x) => x.ref === r);
          return <li key={r}>{e?.title ?? r}</li>;
        })}</ol>
      </Card>
      <div className="flex flex-wrap gap-2">
        {locked
          ? <Link href={`${base}?tab=overview`} className={btn}>Open the engagement</Link>
          : (
            <form action={confirmStartAction}>
              <input type="hidden" name="engagementId" value={engagement.id} /><input type="hidden" name="returnTo" value={`${base}?tab=start`} />
              <button className={btn}>Lock baseline and set due dates</button>
            </form>
          )}
        <Link href={`${base}?tab=plan`} className={btnGhost}>Adjust the plan first</Link>
        <Link href={`${base}?tab=overview`} className={btnGhost}>Skip for now</Link>
      </div>
    </div>
  );
}
