# Decisions
- 2026-12-01: Tailwind v3 chosen over v4 for stable shadcn/ui compatibility.
- 2026-12-01: Pinned prisma and @prisma/client to 6.x (latest tag resolved to an 8.0 RC with a mismatched client).
- 2026-12-01: Pinned typescript@5 (Next 15 does not support TypeScript 7) and eslint@8 (Next 15 `next lint` config).
- 2026-12-01: M0 built in a sandbox that blocks binaries.prisma.sh, so `prisma validate/generate` was NOT run there. First task on a networked machine or CI: run `pnpm prisma validate && pnpm prisma generate` and fix any schema errors before M1.
- 2026-12-01: `next-env.d.ts` is committed so typecheck works before the first build in CI.

## 2026-12-01 build deviations from BUILD_PLAN.md
- ORM: Drizzle + node-postgres instead of Prisma (Prisma engine download is blocked in the build sandbox; Drizzle also keeps raw SQL for trigram search simple). Migrations in `drizzle/`, run with `pnpm db:migrate`.
- UI: hand-rolled Tailwind components and a small Ctrl+K palette instead of shadcn, cmdk, TanStack Table and Recharts. Fewer dependencies, same behavior.
- Drivers: `EMAIL_DRIVER=dev` and `STORAGE_DRIVER=local` exist for dev/e2e and are rejected when `NODE_ENV=production`.
- Item links from search, queue and alerts open `?tab=tracker&item=<id>` (drawer lives on the tracker tab).
- Status selects call `router.refresh()` after the server action so the sticky header readiness updates.
- CSP set at Caddy with `'unsafe-inline'` scripts (see RUNBOOK known gaps).
- Perf check (`pnpm seed:perf`, 50 clients x 2 engagements): search p95 about 16 ms, portfolio p95 about 11 ms at query level.

## 2026-12-04 certificate prerequisites
- External certificates show "Prerequisites" (drawer) and "Blocked by N" (Overview) derived from the engagement's own items via regex rules in `lib/cert-prereqs.ts`. A prerequisite counts as ready when Approved or Not Applicable. Reason: certificates (ISO 27001/22301, VAPT, SOC, independent audit) cannot be obtained before the underlying IT controls and records exist. Derived only, no new tables, so existing engagements pick it up without a migration. Rules are advisory and do not block status changes. The rule list is general consulting practice, not stated by the KSIA source document.

## 2026-12-05 requirements library and AI direction
- Users: internal team only (2 people). No client portal; clients never see the platform.
- Quality gate: preparer and approver must be different people (feasible with 2 team members).
- AI: Oracle OCI Generative AI with Cohere, pinned to Saudi Arabia Central (me-riyadh-1) so evidence stays in the Kingdom. Cohere chat models in Riyadh appear to be dedicated-cluster only per Oracle docs (Dec 2026); confirm cost and availability before building the AI step. Cross-region routing must be disabled.
- Requirements library (`seed/library/ksia-l3-v2.json`, schema `lib/library/schema.ts`): one reviewed entry per requirement with acceptance criteria, evidence spec, rejection reasons, dependencies, owner, effort, lead time and AI checks. Built once, reused for every client. Entries marked ADDED (SUP-xx) are not in the KSIA index but are needed to obtain the certificates (e.g. ISO 27001 SoA, internal audit, management review). Acceptance criteria and lead times are our professional standard, not text from the KSIA source.
- 2026-12-05: AI connection uses OCI Generative AI API keys on the OpenAI-compatible endpoint (`https://inference.generativeai.<region>.oci.oraclecloud.com/openai/v1`). The key is entered on /admin/ai, stored AES-256-GCM encrypted with `SETTINGS_KEY`, never shown or logged. The URL is built from the region only (no free-form host). Oracle recommends IAM auth over API keys for production; revisit when the AI features ship.
- 2026-12-05: Library time model: we perform most gap work ourselves, so each entry carries our working days, client sign-off days, vendor days, and an operating period (records that must accumulate). Work that must be independent (internal audit, certification, penetration test, SOC, independent audit) is done by contracted vendors (`performedBy: VENDOR`).
- 2026-12-05: Vendors (/admin/vendors) hold standard and fast-track days per service. Each engagement's Plan tab chooses a track, a vendor per service, and the ISO running period confirmed by the certification body; the timeline is computed live from the requirements library (`lib/plan.ts`). "Set item due dates from plan" writes planned finish dates to open items through `updateItem` (audited). Items map to library refs by order within kind (DOC/CERT/TECH), matching the source workbook order. Vendors and services are deactivated, never deleted.
- 2026-12-05: Quality gates in `updateItem` (all UI paths): Ready for review needs evidence linked and every library acceptance criterion ticked; Approved only from Ready for review and by a different admin (`ready_by_id`/`approved_by_id`); Not applicable needs a written reason that differs from the template note. Checklist ticks live in `item_checks` (unticking removes the row; every tick/untick is in the audit log). Tests and seeds may pass `{ enforceGates: false }`; UI actions never do.
- 2026-12-05: Baseline and slip: "Lock baseline" stores planned end dates per step; re-baselining needs a reason and is audited. Forecast (`buildForecast`): done items end at approval; open items cannot end before their prerequisites or before today plus remaining work (Not started 100%, In progress 50%, Ready 10%). Slip shows on Plan, Overview and the daily digest.
- 2026-12-05: AI evidence review (`lib/ai/review.ts`): extracts text from PDF (unpdf), DOCX (mammoth), XLSX (exceljs) and text files in memory, sends it with the library standard to OCI Generative AI, stores verdict and findings (short quotes only) in `ai_reviews`. Images and scanned PDFs are flagged for human review. The model can never produce a PASS while a criterion is unconfirmed. Advice only: approval stays human. File contents are never logged; the audit log records only the verdict and file count.
- 2026-12-05: Auditor view (`auditorRating` in lib/readiness.ts): an item is audit-proof only when Approved by a second reviewer AND its latest AI review is PASS; certificates that are not audit-proof and AI FAILs are listed as major findings.
- 2026-12-05: `STORAGE_DRIVER=netlify` stores evidence in Netlify Blobs so the Netlify preview can accept uploads without S3 credentials. Preview only: Oracle production keeps `STORAGE_DRIVER=s3` (OCI Object Storage, Riyadh). Use fake client data on the preview.

## 2026-12-05: Guided engagement wizard
- Decision: new engagements start from `/engagements/new` (client, dates, scope, track and vendors), then a preview tab (`?tab=start`) that locks the baseline and sets due dates. The older client and engagement forms stay as a fallback.
- "No in-house software development" marks controls 16.1–16.7 Not Applicable with a recorded reason; 16.8 (mobile code) still applies.
- ISO 27001 support items SUP-01..03 are real tracker items (111 per engagement). Existing engagements are backfilled with `pnpm backfill:items`.
- Reason: starting a client took three tabs and it was easy to skip dates or the baseline.
