import { getDb, schema } from '@/lib/db';
import { eq } from 'drizzle-orm';
import { sendMail } from '@/lib/email';
import { getEnv } from '@/lib/env';
import { getAlerts, getMyQueue } from '@/lib/services/dashboard';
import { slippingEngagements } from '@/lib/services/engagement-plan';

/** One plain-text email per active admin: overdue, due this week, waiting for review, expiring certificates. */
export async function sendDailyDigests(): Promise<number> {
  const admins = await getDb().select().from(schema.admins).where(eq(schema.admins.isActive, true));
  const alerts = await getAlerts();
  const slipping = await slippingEngagements();
  const base = getEnv().APP_URL;
  let sent = 0;
  for (const a of admins) {
    const q = await getMyQueue(a.id);
    if (!q.overdue.length && !q.thisWeek.length && !q.review.length && !alerts.length && !slipping.length) continue;
    const line = (x: { clientCode: string; title: string; href: string }) => `  - ${x.clientCode}: ${x.title}\n    ${base}${x.href}`;
    const parts = [`Good morning ${a.name},`, ''];
    if (slipping.length) parts.push(`BEHIND BASELINE (${slipping.length})`, ...slipping.slice(0, 15).map((x) => `  - ${x.clientCode} ${x.engagement}: ${x.slipDays} days late, ${x.late} step(s) past due\n    ${base}${x.href}`), '');
    if (q.overdue.length) parts.push(`OVERDUE (${q.overdue.length})`, ...q.overdue.slice(0, 15).map(line), '');
    if (q.thisWeek.length) parts.push(`DUE THIS WEEK (${q.thisWeek.length})`, ...q.thisWeek.slice(0, 15).map(line), '');
    if (q.review.length) parts.push(`WAITING FOR REVIEW (${q.review.length})`, ...q.review.slice(0, 15).map(line), '');
    if (alerts.length) parts.push('CERTIFICATES AND DEADLINES', ...alerts.slice(0, 15).map((x) => `  - ${x.text}\n    ${base}${x.href}`), '');
    await sendMail({ to: a.email, subject: `Readiness Hub: your day (${q.overdue.length} overdue)`, text: parts.join('\n') });
    sent++;
  }
  return sent;
}
