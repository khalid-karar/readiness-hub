import { and, eq, ne } from 'drizzle-orm';
import { getDb, getPool, schema } from '@/lib/db';
import type { ItemStatus } from '@/lib/db/schema';
import { bucketFromCounts, computeReadiness, type ReadinessItem } from '@/lib/readiness';

export async function loadReadinessItems(engagementId: string): Promise<ReadinessItem[]> {
  return getDb()
    .select({
      status: schema.items.status, kind: schema.items.kind, itScope: schema.items.itScope,
      domainNumber: schema.items.domainNumber, domainName: schema.items.domainName, expiryDate: schema.items.expiryDate,
    })
    .from(schema.items)
    .where(eq(schema.items.engagementId, engagementId));
}

export type PortfolioRow = {
  engagementId: string; engagementName: string; clientId: string; clientName: string; clientCode: string; clientSlug: string;
  readiness: number; approvedPct: number; applicable: number; targetDate: Date | null; auditDate: Date | null;
  overdue: number; expiringCerts: number; lastActivity: Date | null; status: string;
};

/** Aggregated in SQL so the home page stays fast with many clients. */
export async function getPortfolio(): Promise<PortfolioRow[]> {
  const { rows } = await getPool().query(`
    select e.id as eid, e.name as ename, e.status as estatus, e.target_date, e.audit_date,
           c.id as cid, c.name as cname, c.short_code, c.slug,
           count(*) filter (where i.status = 'NOT_STARTED') as ns,
           count(*) filter (where i.status = 'IN_PROGRESS') as ip,
           count(*) filter (where i.status = 'READY_FOR_REVIEW') as rr,
           count(*) filter (where i.status = 'APPROVED') as ap,
           count(*) filter (where i.status = 'NOT_APPLICABLE') as na,
           count(*) filter (where i.due_date < now() and i.status not in ('APPROVED','NOT_APPLICABLE')) as overdue,
           count(*) filter (where i.kind = 'CERTIFICATE' and i.status <> 'NOT_APPLICABLE' and i.expiry_date < now() + interval '90 days') as expiring,
           max(i.updated_at) as last_activity
    from engagements e
    join clients c on c.id = e.client_id and c.status = 'ACTIVE'
    left join items i on i.engagement_id = e.id
    where e.status <> 'CLOSED'
    group by e.id, c.id
    order by c.name, e.created_at`);
  return rows.map((r) => {
    const b = bucketFromCounts({ NOT_STARTED: +r.ns, IN_PROGRESS: +r.ip, READY_FOR_REVIEW: +r.rr, APPROVED: +r.ap, NOT_APPLICABLE: +r.na });
    return {
      engagementId: r.eid, engagementName: r.ename, clientId: r.cid, clientName: r.cname, clientCode: r.short_code, clientSlug: r.slug,
      readiness: b.readiness, approvedPct: b.approvedPct, applicable: b.applicable, targetDate: r.target_date, auditDate: r.audit_date,
      overdue: +r.overdue, expiringCerts: +r.expiring, lastActivity: r.last_activity, status: r.estatus,
    };
  });
}

export type QueueItem = { kind: 'item' | 'task'; id: string; title: string; clientCode: string; href: string; due: Date | null; status: string };

export async function getMyQueue(adminId: string): Promise<{ overdue: QueueItem[]; thisWeek: QueueItem[]; review: QueueItem[]; other: QueueItem[] }> {
  const pool = getPool();
  const [items, tasks] = await Promise.all([
    pool.query(`select i.id, i.title, i.status, i.due_date, c.short_code, c.slug, e.id as eid from items i
      join engagements e on e.id = i.engagement_id join clients c on c.id = e.client_id and c.status <> 'ARCHIVED'
      where i.assignee_admin_id = $1 and i.status not in ('APPROVED','NOT_APPLICABLE') order by i.due_date nulls last limit 200`, [adminId]),
    pool.query(`select t.id, t.title, t.status, t.due_date, c.short_code, c.slug from tasks t
      join clients c on c.id = t.client_id and c.status <> 'ARCHIVED'
      where t.assignee_admin_id = $1 and t.status <> 'DONE' order by t.due_date nulls last limit 200`, [adminId]),
  ]);
  const all: QueueItem[] = [
    ...items.rows.map((r): QueueItem => ({ kind: 'item', id: r.id, title: r.title, clientCode: r.short_code, href: `/c/${r.slug}/e/${r.eid}?tab=tracker&item=${r.id}`, due: r.due_date, status: r.status })),
    ...tasks.rows.map((r): QueueItem => ({ kind: 'task', id: r.id, title: r.title, clientCode: r.short_code, href: `/c/${r.slug}/tasks?task=${r.id}`, due: r.due_date, status: r.status })),
  ];
  const now = Date.now();
  const out = { overdue: [] as QueueItem[], thisWeek: [] as QueueItem[], review: [] as QueueItem[], other: [] as QueueItem[] };
  for (const q of all) {
    if (q.due && q.due.getTime() < now) out.overdue.push(q);
    else if (q.due && q.due.getTime() < now + 7 * 86_400_000) out.thisWeek.push(q);
    else if (q.status === 'READY_FOR_REVIEW') out.review.push(q);
    else out.other.push(q);
  }
  return out;
}

/** Items another person marked ready for review: these wait for my approval (the person who marked them ready cannot approve). */
export async function getAwaitingMyApproval(adminId: string): Promise<QueueItem[]> {
  const r = await getPool().query(`select i.id, i.title, i.status, i.due_date, c.short_code, c.slug, e.id as eid from items i
    join engagements e on e.id = i.engagement_id join clients c on c.id = e.client_id and c.status <> 'ARCHIVED'
    where i.status = 'READY_FOR_REVIEW' and (i.ready_by_id is null or i.ready_by_id <> $1) order by i.ready_at nulls last limit 50`, [adminId]);
  return r.rows.map((x): QueueItem => ({ kind: 'item', id: x.id, title: x.title, clientCode: x.short_code, href: `/c/${x.slug}/e/${x.eid}?tab=tracker&item=${x.id}`, due: x.due_date, status: x.status }));
}

export type Alert = { level: 'warn' | 'danger'; text: string; href: string };

export async function getAlerts(): Promise<Alert[]> {
  const pool = getPool();
  const certs = await pool.query(`select i.title, i.expiry_date, c.short_code, c.slug, e.id as eid, i.id from items i
    join engagements e on e.id = i.engagement_id join clients c on c.id = e.client_id and c.status = 'ACTIVE'
    where i.kind = 'CERTIFICATE' and i.status <> 'NOT_APPLICABLE' and i.expiry_date < now() + interval '90 days' order by i.expiry_date limit 50`);
  const alerts: Alert[] = certs.rows.map((r) => {
    const expired = r.expiry_date.getTime() < Date.now();
    return { level: expired ? 'danger' : 'warn', text: `${r.short_code}: ${r.title} ${expired ? 'expired' : 'expires'} ${r.expiry_date.toISOString().slice(0, 10)}`, href: `/c/${r.slug}/e/${r.eid}?tab=tracker&item=${r.id}` } as Alert;
  });
  for (const p of await getPortfolio()) {
    const d = p.auditDate ? Math.ceil((p.auditDate.getTime() - Date.now()) / 86_400_000) : null;
    if (d !== null && d >= 0 && d <= 30 && p.readiness < 80) alerts.push({ level: 'danger', text: `${p.clientCode}: audit in ${d} days, readiness only ${p.readiness}%`, href: `/c/${p.clientSlug}/e/${p.engagementId}` });
  }
  return alerts;
}

export function riyadhDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d);
}

/** Upserts today's snapshot for every open engagement. Run daily by the worker. */
export async function writeSnapshots(now: Date = new Date()): Promise<number> {
  const db = getDb();
  const engs = await db.select({ id: schema.engagements.id }).from(schema.engagements).where(and(ne(schema.engagements.status, 'CLOSED')));
  const date = riyadhDate(now);
  for (const e of engs) {
    const report = computeReadiness(await loadReadinessItems(e.id), now);
    const counts = { status: report.counts, byDomain: report.byDomain.map((d) => ({ n: d.number, r: d.readiness })) };
    await db
      .insert(schema.readinessSnapshots)
      .values({ engagementId: e.id, date, readiness: report.readiness, approvedPct: report.approvedPct, counts })
      .onConflictDoUpdate({ target: [schema.readinessSnapshots.engagementId, schema.readinessSnapshots.date], set: { readiness: report.readiness, approvedPct: report.approvedPct, counts } });
  }
  return engs.length;
}

export type { ItemStatus };
