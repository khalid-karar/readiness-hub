# Readiness Hub: instructions for Claude

Internal tool for managing client certification-readiness engagements (KSIA L3 V2, NCA ECC, ISO 27001, …). Full spec: `docs/BUILD_PLAN.md`. Read it before any work.

## Working rules
- Build **one milestone per PR**, in order (BUILD_PLAN Section 9). State which milestone you are on at the start of each session.
- A milestone is done only when its acceptance criteria pass and `pnpm lint && pnpm typecheck && pnpm test && pnpm build` is green.
- Record any decision the plan does not cover in `docs/DECISIONS.md` (date, decision, reason).
- Do not add infrastructure the plan rules out (Redis, queues, Kubernetes, extra services).
- Use American English in code, UI copy, and docs.

## Code rules
- TypeScript strict; no `any` without a comment explaining why.
- Every server action and route handler: `requireAdmin()` first, then Zod-validate input.
- All DB access through Drizzle in `/lib`; no raw SQL except search (`lib/search.ts`) and migrations for extensions/indexes.
- Every mutation writes an `ActivityLog` entry via `lib/audit.ts`.
- Any write to a searchable entity must refresh its `searchText` via `lib/normalize.ts`.
- Readiness math lives only in `lib/readiness.ts`.
- Nothing is hard-deleted from the UI (archive, supersede, or mark Not Applicable).
- All dates stored in UTC, displayed in Asia/Riyadh.
- Never log OTP codes, session tokens, presigned URLs, or file contents.

## Local dev
- `docker compose -f docker-compose.dev.yml up -d` (Postgres, MinIO, Mailpit)
- `pnpm db:migrate && pnpm seed` then `pnpm dev`
- OTP emails appear in Mailpit at http://localhost:8025
