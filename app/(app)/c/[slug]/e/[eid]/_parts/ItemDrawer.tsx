import { certPrereqs } from '@/lib/cert-prereqs';
import Link from 'next/link';
import { libraryEntryForItem } from '@/lib/library';
import CriterionCheck from '@/components/CriterionCheck';
import { latestReview } from '@/lib/ai/review';
import type { ReviewOutput } from '@/lib/ai/review';
import { and, desc, eq, notInArray } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { ITEM_STATUSES, PRIORITIES } from '@/lib/db/schema';
import { listAdmins } from '@/lib/queries';
import { PRIORITY_LABEL, STATUS_LABEL, fmtDate, fmtDateTime, formatBytes, inputDate } from '@/lib/ui';
import { btn, btnGhost, input, label } from '@/components/ui';
import ItemStepBar from '@/components/ItemStepBar';
import DropZone from '@/components/DropZone';
import DrawerKeys from '@/components/DrawerKeys';
import TaskStatusSelect from '@/components/TaskStatusSelect';
import { runAiReviewAction, addCommentAction, createTaskAction, linkEvidenceAction, unlinkEvidenceAction, updateItemAction } from '@/app/(app)/actions';

type Item = typeof schema.items.$inferSelect;

export default async function ItemDrawer({ client, engagement, item, cur, closeHref, prevHref, nextHref }: {
  slug?: string; client: typeof schema.clients.$inferSelect; engagement: typeof schema.engagements.$inferSelect; item: Item; cur: string; closeHref: string; prevHref?: string; nextHref?: string;
}) {
  const db = getDb();
  const admins = await listAdmins();
  const adminName = new Map(admins.map((a) => [a.id, a.name]));
  const evidence = await db
    .select({ doc: schema.documents, v: schema.documentVersions })
    .from(schema.itemEvidence)
    .innerJoin(schema.documents, eq(schema.documents.id, schema.itemEvidence.documentId))
    .leftJoin(schema.documentVersions, eq(schema.documentVersions.id, schema.documents.currentVersionId))
    .where(eq(schema.itemEvidence.itemId, item.id));
  const linkedIds = evidence.map((e) => e.doc.id);
  const [linkable, tasks, comments, activity] = await Promise.all([
    db.select({ id: schema.documents.id, title: schema.documents.title }).from(schema.documents)
      .where(linkedIds.length ? and(eq(schema.documents.clientId, client.id), notInArray(schema.documents.id, linkedIds)) : eq(schema.documents.clientId, client.id))
      .orderBy(desc(schema.documents.updatedAt)).limit(100),
    db.select().from(schema.tasks).where(eq(schema.tasks.itemId, item.id)),
    db.select().from(schema.comments).where(and(eq(schema.comments.entityType, 'ITEM'), eq(schema.comments.entityId, item.id))).orderBy(desc(schema.comments.createdAt)).limit(30),
    db.select().from(schema.activityLog).where(and(eq(schema.activityLog.entityType, 'item'), eq(schema.activityLog.entityId, item.id))).orderBy(desc(schema.activityLog.createdAt)).limit(12),
  ]);
  const prereqs = item.kind === 'CERTIFICATE'
    ? certPrereqs(item, await db.select({ id: schema.items.id, kind: schema.items.kind, title: schema.items.title, status: schema.items.status }).from(schema.items).where(eq(schema.items.engagementId, engagement.id)))
    : null;
  const entry = await libraryEntryForItem(item);
  const ticked = new Set((await db.select({ c: schema.itemChecks.criterion }).from(schema.itemChecks).where(eq(schema.itemChecks.itemId, item.id))).map((r) => r.c));
  const locked = item.status === 'READY_FOR_REVIEW' || item.status === 'APPROVED';
  const review = entry ? await latestReview(item.id) : null;
  const rf = review?.findings as (Partial<ReviewOutput> & { files?: { fileName: string; note: string | null }[] }) | undefined;
  const vTone: Record<string, string> = { PASS: 'bg-green-100 text-green-800', PARTIAL: 'bg-amber-100 text-amber-900', FAIL: 'bg-red-100 text-red-800', ERROR: 'bg-slate-200 text-slate-700' };
  const sTone: Record<string, string> = { met: 'text-green-700', not_met: 'text-red-700', unclear: 'text-amber-700' };
  const yn = (v: boolean | null) => (v === null ? '' : v ? 'yes' : 'no');

  return (
    <aside role="complementary" aria-label="Item details" className="fixed inset-y-0 right-0 z-40 w-full max-w-xl overflow-y-auto border-l border-slate-200 bg-white shadow-2xl">
      <DrawerKeys closeHref={closeHref} prevHref={prevHref} nextHref={nextHref} />
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <span className="text-xs text-slate-500">{item.ref}</span>
        <span className="ml-auto flex gap-1 text-sm">
          {prevHref ? <Link href={prevHref} className={btnGhost} aria-label="Previous item (k)">↑ k</Link> : null}
          {nextHref ? <Link href={nextHref} className={btnGhost} aria-label="Next item (j)">↓ j</Link> : null}
          <Link href={closeHref} className={btnGhost} aria-label="Close (Esc)">Close ✕</Link>
        </span>
      </div>
      <div className="space-y-5 p-4">
        <div>
          <h2 className="text-lg font-semibold text-navy" dir="auto">{item.title}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{item.domainName ? `Domain ${item.domainNumber} – ${item.domainName}` : item.kind.replace('_', ' ').toLowerCase()}{item.docType ? ` · ${item.docType}` : ''}{item.relatedFrameworks ? ` · ${item.relatedFrameworks}` : ''}</p>
          {item.system && <p className="text-xs text-slate-500">System: {item.system}</p>}
          {item.screenshotsRequired && <p className="mt-1 text-xs text-amber-800">Screenshots required — show the company name/domain and a 2026 date.</p>}
        </div>

        <ItemStepBar itemId={item.id} returnTo={cur} s={{ evidence: evidence.length > 0, checklist: !entry || ticked.size >= entry.acceptance.length, ready: item.status === 'READY_FOR_REVIEW', approved: item.status === 'APPROVED', hasChecklist: !!entry, startedByMe: false, status: item.status }} />

        {entry && (
          <section aria-label="Standard" className="rounded-md border border-slate-200 bg-slate-50 p-3">
            <div className="mb-1 flex items-center gap-2">
              <span className="rounded bg-navy px-1.5 text-[11px] font-semibold text-amber-300">{entry.ref}</span>
              <h3 className="text-sm font-semibold text-navy">Our standard</h3>
              <span className="ml-auto text-xs text-slate-500">{ticked.size} of {entry.acceptance.length} criteria met</span>
            </div>
            <p className="mb-2 text-xs text-slate-600"><b>Auditor is testing:</b> {entry.intent}</p>
            <h4 className="text-xs font-semibold uppercase text-slate-500">Acceptance criteria (all must pass)</h4>
            <ul className="mb-2 mt-1 space-y-1">{entry.acceptance.map((a, i) => <CriterionCheck key={i} itemId={item.id} index={i} text={a} checked={ticked.has(i)} locked={locked} />)}</ul>
            {locked && <p className="mb-2 text-xs text-slate-500">Checklist locked while the item is {item.status === 'APPROVED' ? 'approved' : 'in review'}.</p>}
            <h4 className="text-xs font-semibold uppercase text-slate-500">Evidence required</h4>
            <ul className="mb-2 mt-1 list-disc pl-5 text-xs text-slate-700">{entry.evidence.map((v, i) => <li key={i}><b>{v.name}</b> — {v.format}{v.signedBy ? `; signed by ${v.signedBy}` : ''}{v.freshness ? `; ${v.freshness}` : ''}</li>)}</ul>
            <details className="text-xs"><summary className="cursor-pointer text-slate-500">Rejected if… / notes</summary>
              <ul className="mt-1 list-disc pl-5 text-red-800">{entry.rejectIf.map((r, i) => <li key={i}>{r}</li>)}</ul>
              {entry.notes && <p className="mt-1 text-slate-600">{entry.notes}</p>}
            </details>
          </section>
        )}
        <p className="text-xs text-slate-500">
          {item.readyById ? <>Marked ready by {adminName.get(item.readyById) ?? 'unknown'} on {fmtDate(item.readyAt)}. </> : null}
          {item.approvedById ? <>Approved by {adminName.get(item.approvedById) ?? 'unknown'} on {fmtDate(item.approvedAt)}.</> : item.status === 'READY_FOR_REVIEW' ? 'Waiting for a second person to approve.' : 'Ready for review needs all criteria ticked and evidence attached; a different person approves.'}
        </p>

        <form action={updateItemAction} className="grid grid-cols-2 gap-3">
          <input type="hidden" name="itemId" value={item.id} /><input type="hidden" name="returnTo" value={cur} />
          <div><label className={label} htmlFor="d-priority">Priority</label>
            <select id="d-priority" name="priority" defaultValue={item.priority} className={input}>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select></div>
          <div><label className={label} htmlFor="d-assignee">Assignee (our team)</label>
            <select id="d-assignee" name="assigneeAdminId" defaultValue={item.assigneeAdminId ?? ''} className={input}><option value="">Unassigned</option>{admins.filter((a) => a.isActive || a.id === item.assigneeAdminId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div><label className={label} htmlFor="d-due">Due date</label><input id="d-due" type="date" name="dueDate" defaultValue={inputDate(item.dueDate)} className={input} /></div>
          <div className="col-span-2"><label className={label} htmlFor="d-owner">Client-side owner</label><input id="d-owner" name="ownerText" defaultValue={item.ownerText ?? ''} dir="auto" className={input} /></div>
          {item.kind === 'CERTIFICATE' && (<>
            <div className="col-span-2"><label className={label} htmlFor="d-issuer">Issuer / provider</label><input id="d-issuer" name="issuer" defaultValue={item.issuer ?? ''} className={input} /></div>
            <div><label className={label} htmlFor="d-issue">Issue date</label><input id="d-issue" type="date" name="issueDate" defaultValue={inputDate(item.issueDate)} className={input} /></div>
            <div><label className={label} htmlFor="d-expiry">Expiry / renewal date</label><input id="d-expiry" type="date" name="expiryDate" defaultValue={inputDate(item.expiryDate)} className={input} /></div>
          </>)}
          {item.kind === 'TECH_EVIDENCE' && (<>
            <div><label className={label} htmlFor="d-cn">Company name / domain visible?</label>
              <select id="d-cn" name="companyNameVisible" defaultValue={yn(item.companyNameVisible)} className={input}><option value="">Not checked</option><option value="yes">Yes</option><option value="no">No</option></select></div>
            <div><label className={label} htmlFor="d-ed">Evidence date visible?</label>
              <select id="d-ed" name="evidenceDateVisible" defaultValue={yn(item.evidenceDateVisible)} className={input}><option value="">Not checked</option><option value="yes">Yes</option><option value="no">No</option></select></div>
          </>)}
          {item.mgmtApprovalRequired && <div className="col-span-2"><label className={label} htmlFor="d-appr">Management approval (signed) on</label><input id="d-appr" type="date" name="mgmtApprovedAt" defaultValue={inputDate(item.mgmtApprovedAt)} className={input} /></div>}
          <div className="col-span-2"><label className={label} htmlFor="d-gap">Gap / action required</label><textarea id="d-gap" name="gapAction" rows={2} defaultValue={item.gapAction ?? ''} dir="auto" className={input} /></div>
          <div className="col-span-2"><label className={label} htmlFor="d-notes">Notes</label><textarea id="d-notes" name="notes" rows={2} defaultValue={item.notes ?? ''} dir="auto" className={input} /></div>
          <details className="col-span-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
            <summary className="cursor-pointer text-slate-600">Advanced: set status directly</summary>
            <div className="mt-2"><label className={label} htmlFor="d-status">Status</label>
              <select id="d-status" name="status" defaultValue={item.status} className={input}>{ITEM_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
              <p className="mt-1 text-xs text-slate-500">The same rules apply: evidence, every criterion ticked, and a second person to approve. Use this for In progress, Not started or Not applicable.</p></div>
          </details>
          <div className="col-span-2"><button className={btn}>Save changes</button></div>
        </form>

        {prereqs && prereqs.total > 0 && (
          <section aria-label="Prerequisites">
            <h3 className="mb-1 text-sm font-semibold text-navy">Prerequisites ({prereqs.done} of {prereqs.total} ready)</h3>
            <p className="mb-1 text-xs text-slate-500">{prereqs.blockers ? `Blocked by ${prereqs.blockers}. Approve or mark these Not applicable first.` : 'All prerequisites are approved.'}</p>
            <ul className="space-y-1 text-sm">{prereqs.list.map((p) => (
              <li key={p.itemId} className="flex items-center gap-2">
                <span aria-hidden className={p.done ? 'text-green-700' : 'text-amber-700'}>{p.done ? '✓' : '○'}</span>
                <Link className="min-w-0 flex-1 truncate hover:underline" dir="auto" title={p.label} href={`${closeHref.split('?')[0]}?tab=tracker&item=${p.itemId}`}>{p.label}</Link>
                <span className="text-xs text-slate-500">{p.status ? STATUS_LABEL[p.status] : ''}</span>
              </li>
            ))}</ul>
          </section>
        )}

        {entry && (
          <section aria-label="AI auditor review" className="rounded-md border border-slate-200 p-3">
            <div className="mb-1 flex items-center gap-2">
              <h3 className="text-sm font-semibold text-navy">AI auditor review</h3>
              {review && <span className={`rounded px-1.5 text-xs font-semibold ${vTone[review.verdict] ?? ''}`}>{review.verdict}</span>}
              <form action={runAiReviewAction} className="ml-auto"><input type="hidden" name="itemId" value={item.id} /><input type="hidden" name="returnTo" value={cur} />
                <button className={btnGhost} disabled={evidence.length === 0}>{review ? 'Review again' : 'Run AI review'}</button></form>
            </div>
            {!review ? <p className="text-xs text-slate-500">{evidence.length ? 'Checks the attached evidence against our standard, like an auditor would. Advice only: a person still approves.' : 'Attach evidence first.'}</p> : (
              <div className="space-y-2 text-xs">
                <p className="text-slate-700">{review.summary}</p>
                {rf?.criteria && <ul className="space-y-1">{rf.criteria.map((c) => <li key={c.index}><span className={`font-semibold ${sTone[c.status] ?? ''}`}>{c.status === 'met' ? '✓' : c.status === 'not_met' ? '✗' : '?'}</span> {entry.acceptance[c.index] ?? `Criterion ${c.index}`}<div className="pl-4 text-slate-500">{c.reason}{c.quote ? <> — <q dir="auto">{c.quote}</q></> : null}</div></li>)}</ul>}
                {!!rf?.redFlags?.length && <ul className="list-disc pl-5 text-red-800">{rf.redFlags.map((x, i) => <li key={i}>{x}</li>)}</ul>}
                {rf?.files?.filter((x) => x.note).map((x, i) => <p key={i} className="text-amber-800">{x.fileName}: {x.note}</p>)}
                <p className="text-slate-400">{fmtDateTime(review.createdAt)} · {review.model} · advice only</p>
              </div>
            )}
          </section>
        )}

        <section aria-label="Evidence">
          <h3 className="mb-1 text-sm font-semibold text-navy">Evidence ({evidence.length})</h3>
          <ul className="mb-2 space-y-1 text-sm">
            {evidence.map(({ doc, v }) => (
              <li key={doc.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate" dir="auto">{v ? <a className="underline" href={`/api/files/${v.id}`} target="_blank" rel="noreferrer">{doc.title}</a> : doc.title}<span className="ml-1 text-xs text-slate-400">{v ? `v${v.versionNo} · ${formatBytes(v.sizeBytes)} · ${fmtDate(v.uploadedAt)}` : ''}</span></span>
                <form action={unlinkEvidenceAction}><input type="hidden" name="itemId" value={item.id} /><input type="hidden" name="documentId" value={doc.id} /><input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={cur} /><button className="text-xs text-slate-400 hover:text-red-700" aria-label={`Unlink ${doc.title}`}>Unlink</button></form>
              </li>
            ))}
            {evidence.length === 0 && <li className="text-slate-500">No evidence attached yet.</li>}
          </ul>
          <DropZone clientId={client.id} engagementId={engagement.id} itemId={item.id} compact label="Drop evidence here or click to upload" />
          {linkable.length > 0 && (
            <form action={linkEvidenceAction} className="mt-2 flex gap-2">
              <input type="hidden" name="itemId" value={item.id} /><input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={cur} />
              <select name="documentId" aria-label="Link an existing document" className={`${input} flex-1`}><option value="">Link an existing document…</option>{linkable.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
              <button className={btnGhost}>Link</button>
            </form>
          )}
        </section>

        <section aria-label="Tasks">
          <h3 className="mb-1 text-sm font-semibold text-navy">Tasks ({tasks.length})</h3>
          <ul className="mb-2 space-y-1 text-sm">{tasks.map((t) => <li key={t.id} className="flex items-center gap-2"><TaskStatusSelect taskId={t.id} value={t.status} returnTo={cur} /><span className="flex-1" dir="auto">{t.title}</span><span className="text-xs text-slate-400">{fmtDate(t.dueDate)}</span></li>)}</ul>
          <form action={createTaskAction} className="grid grid-cols-6 gap-2">
            <input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="engagementId" value={engagement.id} /><input type="hidden" name="itemId" value={item.id} /><input type="hidden" name="returnTo" value={cur} />
            <input name="title" required placeholder="New task for this item" aria-label="Task title" dir="auto" className={`${input} col-span-6`} />
            <select name="assigneeAdminId" aria-label="Task assignee" className={`${input} col-span-3`}><option value="">Unassigned</option>{admins.filter((a) => a.isActive).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <input type="date" name="dueDate" aria-label="Task due date" className={`${input} col-span-2`} />
            <button className={`${btnGhost} col-span-1`}>Add</button>
          </form>
        </section>

        <section aria-label="Comments">
          <h3 className="mb-1 text-sm font-semibold text-navy">Comments</h3>
          <form action={addCommentAction} className="mb-2 flex gap-2">
            <input type="hidden" name="entityType" value="ITEM" /><input type="hidden" name="entityId" value={item.id} /><input type="hidden" name="clientId" value={client.id} /><input type="hidden" name="returnTo" value={cur} />
            <input name="body" required placeholder="Add a comment" aria-label="Comment" dir="auto" className={`${input} flex-1`} /><button className={btnGhost}>Post</button>
          </form>
          <ul className="space-y-2 text-sm">{comments.map((c) => <li key={c.id}><span className="text-xs text-slate-400">{adminName.get(c.authorId) ?? 'Admin'} · {fmtDateTime(c.createdAt)}</span><p dir="auto" className="whitespace-pre-wrap">{c.body}</p></li>)}</ul>
        </section>

        <section aria-label="Activity">
          <h3 className="mb-1 text-sm font-semibold text-navy">Activity</h3>
          <ul className="space-y-0.5 text-xs text-slate-500">{activity.map((a) => <li key={a.id}>{fmtDateTime(a.createdAt)} · {adminName.get(a.actorId ?? '') ?? 'System'} · {a.action.replace('item.', '').replace('_', ' ')}</li>)}{activity.length === 0 && <li>No activity yet.</li>}</ul>
        </section>
      </div>
    </aside>
  );
}
