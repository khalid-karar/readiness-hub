# UX simplification handoff (branch `feature/ux-simplify`)

Order of work, one commit per step. Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before each commit. Use American English.

## Done (committed)
1. Start date field in engagement Settings (`updateEngagementAction` saves `startDate`).
2. ISO items SUP-01..03 are now real tracker items (`ensureLibraryItems` in `lib/library/index.ts`, called from `createEngagement`; `libraryEntryForItem` and `itemsByRef` map them by ref). Tests updated to 111 items. Backfill for existing engagements: `pnpm backfill:items` (run it against Neon after deploy).

## In progress (uncommitted files, not yet wired up or typechecked)
3. **New engagement wizard (DONE, committed).**
   - `lib/services/onboarding.ts`: `startEngagement` (done).
   - `startEngagementAction` and `confirmStartAction` added to `app/(app)/actions.ts`.
   - `components/EngagementWizard.tsx` (4 steps, client component).
   - STILL TO DO:
     - Add route `app/(app)/c/new/page.tsx` or `app/(app)/engagements/new/page.tsx`. Load `listClients`, `listFrameworks` and `vendorOptions()` and render the wizard. Link it from Home and the Clients page, replacing the old client form and engagement form.
     - Add the `?tab=start` view in `app/(app)/c/[slug]/e/[eid]/page.tsx`: the plan preview (finish date, duration, vs. target/audit date, a warning if the plan finishes after the target) and a "Lock baseline and set due dates" button posting to `confirmStartAction`. Reuse the tiles from `_parts/Plan.tsx`.
     - Tests: integration test for `startEngagement` (new client, noDevelopment marks 16.1–16.7 Not Applicable, vendors saved); an e2e for the wizard.
     - Record decisions in `docs/DECISIONS.md` (noDevelopment scope = domain 16 refs starting "16.1").

## To do
4. **Item step bar (DONE)** in `_parts/ItemDrawer.tsx`: Evidence, Checklist, Ready, Approve, with one main button that changes per step. It appears only when `checkGates` allows it. Move the status dropdown under "Advanced".
5. **Home becomes "Today" (DONE)** (`app/(app)/page.tsx`): waiting for my approval, overdue items, clients behind baseline (`slippingEngagements()`), then the client list with forecast finish and slip. Remove "My queue" (it duplicates Tasks).
6. **Overview (DONE)** (`_parts/Overview.tsx`): one headline "Audit-proof X%" (`auditorRating`) plus the forecast vs. promised date and the top blockers. Move the domain chart and trend lower or behind a toggle.
7. **Menu split (DONE)** in `app/(app)/layout.tsx`: daily (Home, Clients, Tasks, Documents) on top, a "Setup" group below (Frameworks, Admins, Vendors, AI settings, Audit log).
8. **Polish (mostly DONE: bulk bar appears on ticking, Blocked certificates filter, plain words, empty states; Documents filter collapse not done)**
   - Tracker domain headers on one line with a progress bar.
   - Bulk-edit bar only after ticking items.
   - "Blocked" filter (unfinished prerequisites).
   - Plain words: "Progress" instead of "readiness (weighted)", "Awaiting second approval", "Certificates expiring soon".
   - Empty states say what to do next.
   - Documents filters collapse into a search plus a "Filters" button.
9. Merge to main, redeploy Netlify, run `pnpm backfill:items` on Neon.

## Separate open issue (reminder set for Sunday 10:00)
AI settings Test connection returns HTTP 400 against OCI Riyadh with model `cohere.command-a-03-2025`. The model exists on demand in the properm compartment (properm itself uses instance-principal auth and Oracle's native Cohere format). Check the request body sent by `probe`/`aiChat` in `lib/services/ai-settings.ts` against the OpenAI-compatible spec; if that endpoint does not serve Cohere, add the native OCI chat API with request signing.
