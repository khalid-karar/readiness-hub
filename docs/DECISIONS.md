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
