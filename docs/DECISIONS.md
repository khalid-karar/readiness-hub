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
