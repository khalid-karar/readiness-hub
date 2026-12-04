import type { schema } from '@/lib/db';
import { Card, btn, input, label } from '@/components/ui';
import { ENGAGEMENT_STATUSES } from '@/lib/db/schema';
import { inputDate } from '@/lib/ui';
import { updateEngagementAction } from '@/app/(app)/actions';

export default function Settings({ engagement, returnTo }: { engagement: typeof schema.engagements.$inferSelect; returnTo: string }) {
  return (
    <Card title="Engagement settings">
      <form action={updateEngagementAction} className="grid max-w-xl grid-cols-2 gap-3">
        <input type="hidden" name="engagementId" value={engagement.id} /><input type="hidden" name="returnTo" value={returnTo} />
        <div><label className={label} htmlFor="s-status">Status</label>
          <select id="s-status" name="status" defaultValue={engagement.status} className={input}>{ENGAGEMENT_STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase().replace('_', ' ')}</option>)}</select></div>
        <div><label className={label} htmlFor="s-body">Certification body</label><input id="s-body" name="certificationBody" defaultValue={engagement.certificationBody ?? ''} className={input} /></div>
        <div><label className={label} htmlFor="s-start">Start date</label><input id="s-start" type="date" name="startDate" defaultValue={inputDate(engagement.startDate)} className={input} /></div>
        <div><label className={label} htmlFor="s-target">Readiness target</label><input id="s-target" type="date" name="targetDate" defaultValue={inputDate(engagement.targetDate)} className={input} /></div>
        <div><label className={label} htmlFor="s-audit">External audit date</label><input id="s-audit" type="date" name="auditDate" defaultValue={inputDate(engagement.auditDate)} className={input} /></div>
        <div className="col-span-2"><button className={btn}>Save</button></div>
      </form>
    </Card>
  );
}
