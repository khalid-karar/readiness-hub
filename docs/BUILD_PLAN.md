# Readiness Hub: Build Plan

Internal platform for our managed service: preparing client companies for cybersecurity and compliance certifications (KSIA Level 3 V2, NCA ECC, ISO/IEC 27001, ISO 22301, NCA OTCC, and others).

This is **not a product for sale**. It is an internal tool for our team only. It is used by a small number of admins and holds many clients' sensitive evidence (firewall configs, risk registers, policies).

---

## 0. How to use this document (for the builder)

- Build **one milestone at a time** (Section 9). Each milestone is one PR. Do not start the next milestone until every acceptance criterion of the current one passes.
- Read `CLAUDE.md` for coding rules before writing code.
- When this plan is silent, choose the simplest option that keeps the code boring and maintainable, and note the decision in `docs/DECISIONS.md`.
- The source tracker that defines the first framework is in `seed/frameworks/KSIA_Level_3_V2_Certification_Readiness_Tracker.xlsx`. Treat its structure as the canonical example of a framework template.

---

## 1. Goals and non-goals

### Goals
1. **One workspace per client**: current status, target, documents, evidence, tasks, certificates, and activity.
2. **Single role (Admin)**. Any admin can create, deactivate, and reactivate other admins.
3. **Find anything fast**. Across all clients, an admin finds any client, requirement, document, or task in **under 5 seconds and at most 2 interactions** (open the search palette, type, press Enter).
4. **Readiness dashboard per client** plus a portfolio view across all clients.
5. **Email OTP sign-in only**. No passwords.
6. **Hosted in Oracle Cloud Riyadh (me-riyadh-1)**. All data, files, and backups stay in that region.

### Non-goals (v1)
- No client logins and no client portal. Clients receive exported reports (PDF/XLSX).
- No billing, no multi-tenancy for selling, no public sign-up.
- No Arabic UI in v1. Content fields must fully support Arabic text (RTL rendering and Arabic search). The Arabic UI is a later phase.

---

## 2. Tech stack (decided)

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js 15 (App Router) + TypeScript (strict)** | One codebase for UI and API, server components keep pages fast |
| UI | **Tailwind CSS + shadcn/ui**, **TanStack Table** (tracker grid), **cmdk** (search palette), **Recharts** (charts) | Mature, fast to build with |
| DB | **PostgreSQL 16** with `pg_trgm` and `unaccent` extensions | Full-text plus fuzzy search without extra infra |
| ORM | **Drizzle (built; plan said Prisma, see DECISIONS.md)** | Typed schema, migrations |
| Validation | **Zod** on every server action and route handler | Input safety |
| Files | **OCI Object Storage (Riyadh)** via its **S3-compatible API** using `@aws-sdk/client-s3` | Data residency, versioning, cheap |
| Email | **Nodemailer over SMTP**. Default to OCI Email Delivery SMTP; any SMTP works via env vars | OTP delivery |
| Jobs | `node-cron` inside a separate `worker` container (same codebase) | Daily snapshots, expiry alerts, backups |
| Tests | **Vitest** (unit), **Playwright** (e2e) | |
| Runtime | **Docker Compose** on one OCI Compute VM: `app`, `worker`, `postgres`, `caddy` | Simple, cheap, sufficient for internal use |
| TLS | **Caddy** with automatic Let's Encrypt | Zero-config HTTPS |
| CI/CD | **GitHub Actions**: lint, typecheck, test, build; deploy over SSH on merge to `main` | |

Do not add Redis, queues, Kubernetes, or microservices. They are not needed at this scale.

---

## 3. Authentication: email OTP

### Flow
1. `/login`: admin enters email.
2. Server **always** responds "If this email is registered, a code was sent" (no account enumeration).
3. If the email belongs to an **active** admin: generate a 6-digit code, store **only its hash** (SHA-256 with server pepper), expiry **10 minutes**, send by email.
4. `/login/verify`: admin enters code. Max **5 attempts** per code; then the code is invalidated.
5. On success: create a session, set cookie `rh_session` (random 32-byte token, `HttpOnly`, `Secure`, `SameSite=Lax`). Store only the token hash in the DB.
6. Session lifetime: **12 hours absolute**, **2 hours idle** (sliding `lastSeenAt`).

### Rate limits (DB-backed, no Redis)
- OTP requests: max 3 per email per 15 minutes, max 10 per IP per 15 minutes.
- Verify attempts: max 5 per code, max 20 per IP per 15 minutes.

### Admin management
- Bootstrap: on first boot, if no admins exist, create one from `BOOTSTRAP_ADMIN_EMAIL`.
- `/admin/users`: list admins (email, name, active, last login, created by). Actions: **Add admin**, **Deactivate**, **Reactivate**.
- Guards: an admin cannot deactivate themselves; the **last active admin** cannot be deactivated.
- Deactivating an admin **revokes all their sessions** immediately.
- "Sign out all my sessions" button.
- Every auth event (OTP requested, success, failure, lockout, admin created/deactivated) goes to `ActivityLog`.

---

## 4. Domain model

### Core concept
**Framework templates** define requirements once. An **Engagement** (one client pursuing one framework) **copies** the template's requirements into its own **Items**. Edits to a client's items never change the template, and template updates never silently change live engagements. A client can have multiple engagements (for example KSIA L3 V2 and ISO 27001).

```
Framework ─┬─ FrameworkDomain ─── RequirementTemplate
           │
Client ────┴─ Engagement ─┬─ Item ──(many-to-many)── Document ── DocumentVersion
                          ├─ Task
                          └─ ReadinessSnapshot (daily)
```

### Item kinds (from the tracker's three sheets)
| Kind | Source sheet | Extra fields |
|---|---|---|
| `DOCUMENT` | Master Readiness Tracker | doc type, management approval required/obtained |
| `CERTIFICATE` | External Certificates | issuer/provider, issue date, **expiry date** |
| `TECH_EVIDENCE` | Screenshots & Evidence | system/technology, **company name visible?**, **evidence date visible?** |

### Prisma schema (starting point; the builder may refine names, not concepts)

```prisma
enum ItemKind      { DOCUMENT CERTIFICATE TECH_EVIDENCE }
enum ItemStatus    { NOT_STARTED IN_PROGRESS READY_FOR_REVIEW APPROVED NOT_APPLICABLE }
enum ItScope       { IT IT_OT OT SUPPORTING NON_IT }
enum Priority      { LOW MEDIUM HIGH CRITICAL }
enum ClientStatus  { ACTIVE ON_HOLD ARCHIVED }
enum EngagementStatus { PLANNING ACTIVE AUDIT_SCHEDULED CERTIFIED CLOSED }
enum DocStatus     { DRAFT UNDER_REVIEW APPROVED SUPERSEDED }
enum TaskStatus    { TODO DOING BLOCKED DONE }

model Admin {
  id          String   @id @default(cuid())
  email       String   @unique            // stored lowercase
  name        String
  isActive    Boolean  @default(true)
  createdById String?
  createdAt   DateTime @default(now())
  lastLoginAt DateTime?
}

model OtpCode {
  id         String   @id @default(cuid())
  email      String
  codeHash   String
  expiresAt  DateTime
  attempts   Int      @default(0)
  consumedAt DateTime?
  ip         String?
  createdAt  DateTime @default(now())
  @@index([email, createdAt])
}

model Session {
  id         String   @id @default(cuid())
  tokenHash  String   @unique
  adminId    String
  createdAt  DateTime @default(now())
  expiresAt  DateTime
  lastSeenAt DateTime @default(now())
  ip         String?
  userAgent  String?
  revokedAt  DateTime?
}

model Framework {
  id          String  @id @default(cuid())
  code        String  @unique     // "KSIA-L3-V2"
  name        String              // "KSIA Level 3 V2"
  version     String
  description String?
  isActive    Boolean @default(true)
  domains     FrameworkDomain[]
  requirements RequirementTemplate[]
}

model FrameworkDomain {
  id          String @id @default(cuid())
  frameworkId String
  number      Int                 // 1..21
  name        String              // "Cybersecurity Governance"
  @@unique([frameworkId, number])
}

model RequirementTemplate {
  id                   String   @id @default(cuid())
  frameworkId          String
  domainId             String?
  kind                 ItemKind
  ref                  String?  // "1.1–1.4"
  title                String
  docType              String?
  classification       String?
  itScope              ItScope  @default(IT)
  relatedFrameworks    String?
  defaultOwner         String?  // "IT / CISO"
  screenshotsRequired  Boolean  @default(false)
  mgmtApprovalRequired Boolean  @default(false)
  issuer               String?  // certificates
  system               String?  // tech evidence
  guidance             String?  // notes / source
  sortOrder            Int
}

model Client {
  id        String   @id @default(cuid())
  name      String
  nameAr    String?
  slug      String   @unique     // used in URLs: /c/acme
  shortCode String   @unique     // 3–5 chars, e.g. "ACME", used in search
  sector    String?
  status    ClientStatus @default(ACTIVE)
  notes     String?
  createdAt DateTime @default(now())
  contacts  ClientContact[]
  engagements Engagement[]
}

model ClientContact {
  id       String @id @default(cuid())
  clientId String
  name     String
  role     String?   // "CISO", "IT Manager"
  email    String?
  phone    String?
}

model Engagement {
  id                 String   @id @default(cuid())
  clientId           String
  frameworkId        String
  name               String           // "KSIA L3 V2 – 2026"
  status             EngagementStatus @default(PLANNING)
  startDate          DateTime?
  targetDate         DateTime?        // readiness target
  auditDate          DateTime?        // external audit
  certificationBody  String?
  leadAdminId        String?
  items              Item[]
}

model Item {
  id                   String     @id @default(cuid())
  engagementId         String
  templateId           String?    // null = custom item added for this client
  kind                 ItemKind
  domainNumber         Int?
  domainName           String?
  ref                  String?
  title                String
  docType              String?
  classification       String?
  itScope              ItScope
  relatedFrameworks    String?
  ownerText            String?    // client-side owner, e.g. "IT / CISO"
  ownerContactId       String?
  assigneeAdminId      String?    // our team member
  status               ItemStatus @default(NOT_STARTED)
  priority             Priority   @default(MEDIUM)
  dueDate              DateTime?
  gapAction            String?
  notes                String?
  screenshotsRequired  Boolean    @default(false)
  mgmtApprovalRequired Boolean    @default(false)
  mgmtApprovedAt       DateTime?
  issuer               String?
  issueDate            DateTime?
  expiryDate           DateTime?
  system               String?
  companyNameVisible   Boolean?
  evidenceDateVisible  Boolean?
  searchText           String     // normalized title+ref+domain+notes (see Section 6)
  sortOrder            Int
  createdAt            DateTime   @default(now())
  updatedAt            DateTime   @updatedAt
  @@index([engagementId, status])
  @@index([dueDate])
}

model Document {
  id               String    @id @default(cuid())
  clientId         String
  engagementId     String?
  title            String
  category         String?   // Policy, Procedure, Register, Screenshot, Certificate...
  status           DocStatus @default(DRAFT)
  tags             String[]
  currentVersionId String?
  searchText       String
  createdById      String
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
}

model DocumentVersion {
  id           String   @id @default(cuid())
  documentId   String
  versionNo    Int
  storageKey   String   // clients/{clientId}/docs/{documentId}/v{n}/{safeFileName}
  fileName     String
  mimeType     String
  sizeBytes    Int
  sha256       String
  note         String?
  uploadedById String
  uploadedAt   DateTime @default(now())
  @@unique([documentId, versionNo])
}

model ItemEvidence {          // one document can satisfy several items
  itemId     String
  documentId String
  linkedAt   DateTime @default(now())
  @@id([itemId, documentId])
}

model Task {
  id              String     @id @default(cuid())
  clientId        String
  engagementId    String?
  itemId          String?
  title           String
  description     String?
  assigneeAdminId String?
  status          TaskStatus @default(TODO)
  priority        Priority   @default(MEDIUM)
  dueDate         DateTime?
  completedAt     DateTime?
  searchText      String
  createdById     String
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt
}

model Comment {
  id         String   @id @default(cuid())
  clientId   String
  entityType String   // "ITEM" | "DOCUMENT" | "TASK" | "ENGAGEMENT"
  entityId   String
  body       String
  authorId   String
  createdAt  DateTime @default(now())
  @@index([entityType, entityId])
}

model ActivityLog {          // append-only audit trail
  id         String   @id @default(cuid())
  actorId    String?
  clientId   String?
  entityType String
  entityId   String?
  action     String   // "item.status_changed", "document.uploaded", "admin.created", ...
  diff       Json?
  ip         String?
  createdAt  DateTime @default(now())
  @@index([clientId, createdAt])
}

model ReadinessSnapshot {
  id           String   @id @default(cuid())
  engagementId String
  date         DateTime @db.Date
  readiness    Float
  approvedPct  Float
  counts       Json     // per status, per domain
  @@unique([engagementId, date])
}

model PinnedClient { adminId String; clientId String; @@id([adminId, clientId]) }
model RecentView   { id String @id @default(cuid()); adminId String; entityType String; entityId String; label String; href String; viewedAt DateTime @default(now()); @@index([adminId, viewedAt]) }
model SavedView    { id String @id @default(cuid()); adminId String; name String; href String; createdAt DateTime @default(now()) }
```

Add the relations Prisma needs. Use `onDelete: Restrict` everywhere except join tables. **Nothing is hard-deleted in the UI**: clients are archived, documents are superseded, items become Not Applicable.

---

## 5. Readiness scoring (single source of truth: `lib/readiness.ts`)

- Exclude `NOT_APPLICABLE` items from all denominators.
- **Readiness %** (weighted): Approved = 1.0, Ready for Review = 0.75, In Progress = 0.4, Not Started = 0. Weights live in one config object.
- **Approved %** (strict): approved ÷ applicable. Show it next to Readiness so progress is never overstated.
- Computed **overall**, **per domain**, **per kind** (Documents / Certificates / Tech Evidence), and **per IT scope** (IT, OT, …).
- **Certificate health**: count of certificates expired, expiring ≤ 90 days, valid.
- **Days to target** and **days to audit** from the engagement.
- Unit-test this module thoroughly (empty engagement, all N/A, mixed).

---

## 6. Speed: finding things fast (Requirement #3)

This is the most important UX section. Measure against it.

### 6.1 Global search palette (`Ctrl+K` / `Cmd+K`, available everywhere)
- Searches **clients, engagements, items, documents (title + file name + tags), tasks** across all clients in one query.
- Results grouped by type, each showing the **client short code** as a badge (e.g. `ACME · 7.1–7.6 · MFA / PAM screenshots`).
- **Scoping syntax**: typing a client short code first scopes the search (`acme mfa` → only ACME). Prefixes: `c:` clients, `d:` documents, `t:` tasks, `i:` items. A requirement ref like `7.3` matches the `ref` field.
- Empty palette shows **Pinned clients** and **Recent** (last 10 viewed items/docs/clients).
- Enter navigates; `Ctrl+Enter` opens in a new tab.
- Implementation: a single `/api/search?q=` route doing a `UNION ALL` over the tables using `pg_trgm` similarity on `searchText` plus prefix match on `ref`/`shortCode`. GIN trigram indexes on every `searchText` column. Debounce 120 ms. Return the top 8 per group.
- **Arabic normalization** in `lib/normalize.ts`, applied both when writing `searchText` and to the query: lowercase, `unaccent`, strip Arabic diacritics (tashkeel) and tatweel, unify أ/إ/آ → ا, ى → ي, ة → ه.

### 6.2 Always-visible "where are we" header
On every client page, a sticky header shows: **Client name · Engagement (framework) · Readiness % · Approved % · Days to target · Days to audit · Overdue count · Next due item**. Engagement switcher dropdown if the client has more than one.

### 6.3 Navigation
- Left sidebar: Home, Clients, Documents, Tasks, Frameworks, Admin; below it **Pinned clients** (one click away).
- URLs are short and stable: `/c/{slug}`, `/c/{slug}/e/{engagementId}?tab=tracker&status=IN_PROGRESS&domain=7&item={itemId}`.
- **All filters, sort, tab, and open drawer live in the URL** so any view is bookmarkable and shareable between admins. "Save view" stores the URL as a named Saved View.

### 6.4 Tracker grid (the main working screen)
- TanStack Table, grouped by domain (collapsible), virtualized rows.
- Filter chips: Status, Domain, Kind, IT scope, Assignee, Owner, Overdue, Has evidence / Missing evidence, Mgmt approval pending.
- **Inline status change** (one click → dropdown) and **bulk edit** (select rows → status / assignee / due date).
- Clicking a row opens a **right-side drawer** (not a new page) with all item fields, linked evidence, tasks, comments, and activity. `Esc` closes it; `j`/`k` move to the next/previous item while the drawer is open.
- **Drag and drop a file onto a row or the drawer** to upload it as evidence and link it in one step.
- `/` focuses the grid's filter box.

### 6.5 Home (cross-client) view
- **Portfolio table**: every active client/engagement with Readiness %, Approved %, target date, audit date, overdue count, expiring certificates, last activity. Sortable. Click → client.
- **My queue**: items and tasks assigned to me, grouped Overdue / Due this week / Ready for review.
- **Alerts**: certificates expiring ≤ 90 days, engagements with audit ≤ 30 days and Readiness < 80%.

### 6.6 Performance budgets (verify with the seed perf script)
With **50 clients × 2 engagements × 110 items + 2,000 documents + 1,000 tasks**:
- Search palette results p95 **< 250 ms** server time.
- Any page server render p95 **< 600 ms**.
- Tracker grid with 110 items interactive **< 1 s**.
Provide `pnpm seed:perf` to generate this dataset and a small script that prints timings.

---

## 7. Client readiness dashboard (Requirement #4)

Route: `/c/{slug}/e/{engagementId}?tab=overview` (the default tab).

1. **KPI tiles**: Readiness %, Approved %, Applicable items, Overdue, Ready for review (awaiting our sign-off), Certificates expiring ≤ 90 days, Days to audit.
2. **Readiness by domain**: horizontal bar chart, 21 bars, sorted weakest first, each clickable → tracker filtered to that domain.
3. **Status distribution**: stacked bar per kind (Documents / Certificates / Tech Evidence).
4. **Readiness trend**: line chart from `ReadinessSnapshot` (daily).
5. **Top gaps**: the 10 items with `gapAction` set that are Not Started or In Progress, ordered by priority then due date.
6. **External certificates panel**: each certificate with status and expiry badge (Expired / ≤ 90 days / Valid).
7. **Upcoming**: items and tasks due in the next 14 days.

Every chart element and tile links to the filtered tracker view. The dashboard must answer "where are we?" without scrolling on a 1440×900 screen (tiles + domain chart above the fold).

Client-level page `/c/{slug}` shows a card per engagement (mini KPIs) plus contacts, recent documents, recent activity, and open tasks.

---

## 8. Other features

### 8.1 Frameworks and import
- `/frameworks`: list; view a framework's domains and requirements; add, edit, and reorder requirements.
- **XLSX import** of a framework in the tracker's format. Map these sheets and columns:
  - *Master Readiness Tracker* → `DOCUMENT`: ID, KSIA Domain (parse "7 – Identity & Access Management" → number 7, name), Question Ref., Required document / evidence → title, Document type, Classification, IT-related? (`Yes`→IT, `Yes – IT/OT`→IT_OT, `No – OT`→OT, `Supporting`→SUPPORTING, `No`→NON_IT), Related framework, Responsible owner → defaultOwner, Screenshots required, Management approval, Notes / source → guidance.
  - *External Certificates* → `CERTIFICATE`: title, issuer, related domains (store as relatedFrameworks text), classification, notes → guidance.
  - *Screenshots & Evidence* → `TECH_EVIDENCE`: Domain / question → ref (derive domain number from the leading number), System / technology → system, Required screenshot → title, notes → guidance.
  - Show a **preview with row counts and any parse warnings** before committing. Expected for the seed file: 21 domains, 76 documents, 10 certificates, 22 tech evidence items.
- The seed script imports `seed/frameworks/KSIA_Level_3_V2_Certification_Readiness_Tracker.xlsx` as framework `KSIA-L3-V2`.
- The importer must be generic enough to import other frameworks (NCA ECC, ISO 27001) from a sheet with the same column headers.

### 8.2 Clients and engagements
- Create client (name, Arabic name, short code, sector, contacts).
- Create engagement: pick framework → items are copied from the template → optionally bulk-mark items Not Applicable (for example all OT items when the client has no OT).
- Add custom items to an engagement.
- Archive client (hidden from lists and search by default; a "Show archived" toggle).

### 8.3 Documents and evidence
- Upload: max 50 MB; allowed types: pdf, docx, xlsx, pptx, csv, txt, png, jpg, jpeg, zip. Validate by **magic bytes**, not only extension.
- Stored in OCI Object Storage (private bucket, **versioning enabled**). Server streams the upload; computes SHA-256; rejects exact duplicates in the same document (offers to link the existing one).
- New upload on an existing document → new version; old versions remain downloadable.
- Download/preview through a **presigned GET URL valid for 5 minutes**, generated only after the session check. Inline preview for PDF and images.
- Document library per client and a global `/documents` page with filters (client, category, status, framework, uploaded date).
- A document can be linked to multiple items (`ItemEvidence`).

### 8.4 Tasks
- Tasks belong to a client and optionally an engagement and item.
- Views: per client (list + simple kanban by status), global `/tasks` with "Mine" default.
- Quick add from anywhere in the palette: `Ctrl+K` → "New task" → pick client.

### 8.5 Reports and export
- **Readiness report**: print-optimized page `/report/{engagementId}` (cover with client name and date, KPI summary, domain chart, gap list, certificate status, full item table). The admin uses browser Print → PDF. Navy/gold styling, A4.
- **Export engagement to XLSX** in the **same three-sheet format as the source tracker**, with current statuses, owners, evidence file names, gaps, and dates. Use `exceljs`.

### 8.6 Background jobs (`worker` container)
- 00:30 Riyadh time daily: write `ReadinessSnapshot` for each active engagement.
- 07:30 Riyadh time daily: email each admin a digest only if they have overdue or due-today items, or certificates newly entering the 90-day window.
- 02:00 daily: `pg_dump` → gzip → upload to the backup bucket (see Section 10).

---

## 9. Milestones (one PR each)

### M0: Scaffold
Next.js + TS strict + Tailwind + shadcn/ui + Prisma + ESLint/Prettier + Vitest + Playwright. `docker-compose.dev.yml` with Postgres 16 and **MinIO** (stands in for OCI Object Storage locally) and **Mailpit** (catches OTP emails locally). GitHub Actions CI: install, lint, typecheck, unit tests, build.
**Accept**: `pnpm dev` runs; CI green; `.env.example` documents every variable.

### M1: Auth and admins
Section 3 in full, plus `ActivityLog` writes and the middleware that protects every route except `/login*` and `/api/health`.
**Accept**: Playwright e2e signs in via Mailpit OTP; wrong code ×5 invalidates; deactivated admin is logged out on next request; last admin cannot be deactivated; rate limits tested.

### M2: Frameworks and XLSX import
Models, `/frameworks` UI, importer with preview, seed of KSIA-L3-V2.
**Accept**: seed produces exactly 21 domains / 76 / 10 / 22; re-import of the same file is idempotent (updates, no duplicates).

### M3: Clients, engagements, tracker grid, item drawer
Section 8.2 and Section 6.4 (without file drop).
**Accept**: create client → engagement → 108 items appear grouped by 21 domains; inline and bulk status edits are logged in ActivityLog; URL reflects filters and the open drawer; reload restores the exact view.

### M4: Documents and evidence
Section 8.3 plus drag-and-drop on grid rows and the drawer.
**Accept**: upload → version 1; upload again → version 2; both downloadable via expiring URLs; a fake `.pdf` that is really an `.exe` is rejected; one document linked to two items shows on both.

### M5: Tasks
Section 8.4.
**Accept**: create a task from an item drawer; it appears in client tasks, global "Mine", and Home "My queue".

### M6: Dashboards
`lib/readiness.ts`, client dashboard (Section 7), Home portfolio and alerts (Section 6.5), snapshot job.
**Accept**: readiness unit tests pass; clicking a domain bar opens the filtered tracker; the dashboard fits above the fold at 1440×900.

### M7: Search and speed
Section 6.1–6.3, pinned/recent/saved views, keyboard shortcuts, `seed:perf`.
**Accept**: performance budgets in 6.6 met and printed by the timing script; Arabic query "سياسه" finds an item titled "سياسة"; `acme 7.1` returns ACME items with ref 7.1.

### M8: Reports, export, digest
Section 8.5 and the digest job.
**Accept**: exported XLSX opens in Excel with the three sheets and matching headers; print report renders cleanly to A4 PDF.

### M9: Production deployment (OCI Riyadh) and hardening
Section 10 and Section 11.
**Accept**: production URL serves over HTTPS; nightly backup file appears in the bucket; a restore drill into a scratch DB succeeds and is documented in `docs/RUNBOOK.md`.

---

## 10. Hosting on Oracle Cloud, Riyadh region (`me-riyadh-1`)

### Resources (all in me-riyadh-1)
| Resource | Spec |
|---|---|
| VCN | Public subnet for the VM; security list allows **443 and 80 only** from the internet (80 for ACME/redirect), **22 only from our office IP(s)** |
| Compute | VM.Standard.E5.Flex (or A1.Flex), **2 OCPU / 16 GB**, Ubuntu 24.04, 100 GB boot volume, boot volume backup policy enabled |
| Object Storage | Bucket `rh-evidence` (private, versioning on, Oracle-managed encryption); bucket `rh-backups` (private, lifecycle: delete after 35 days) |
| S3 compat access | Customer Secret Key for a dedicated IAM user restricted by policy to these two buckets only |
| Email | OCI Email Delivery with an approved sender (`no-reply@<our-domain>`), SPF and DKIM configured. **Verify Email Delivery is available in me-riyadh-1 when provisioning**; if not, set the SMTP env vars to another provider. Code must not care. |
| DNS | `readiness.<our-domain>` A record → VM public IP |

S3 endpoint format: `https://<namespace>.compat.objectstorage.me-riyadh-1.oraclecloud.com`, region `me-riyadh-1`, `forcePathStyle: true`.

### Deployment
- `docker-compose.prod.yml`: `caddy` (ports 80/443), `app` (Next.js standalone build, internal port 3000), `worker`, `postgres` (volume on the boot disk, **not exposed** outside the Docker network).
- GitHub Actions `deploy.yml` on push to `main` after CI passes: SSH to the VM (key in GitHub Secrets), `git pull`, `docker compose -f docker-compose.prod.yml up -d --build`, run `prisma migrate deploy`, hit `/api/health`, fail the job if unhealthy.
- `.env` lives only on the server (never committed). GitHub holds only the SSH key and host.

### Backups and recovery
- Nightly `pg_dump` to `rh-backups` (Section 8.6). Evidence files are protected by bucket versioning.
- `docs/RUNBOOK.md`: restore DB from a dump, roll back a deploy, rotate secrets, add an admin from the server shell if all admins are locked out (`pnpm admin:create email@...`).

---

## 11. Security baseline (we are a cybersecurity firm; this must be clean)

- HTTPS only; HSTS; strict Content-Security-Policy; `X-Frame-Options: DENY`; `Referrer-Policy: same-origin`. Set in `next.config` headers and Caddy.
- All server actions and route handlers: session check + Zod validation. No route is public except login and health.
- CSRF: rely on SameSite cookies plus Origin header check on mutating requests.
- No secrets in the repo; `gitleaks` step in CI. Dependabot enabled.
- Files never served from the app's public directory; only via short-lived presigned URLs.
- `ActivityLog` is append-only (no update/delete code paths). Admin-visible at `/admin/audit` with filters (actor, client, action, date).
- Log OTP **events**, never OTP **codes**. Never log file contents or presigned URLs.
- Postgres reachable only inside the Docker network; SSH restricted by IP; automatic security updates on the VM (`unattended-upgrades`).
- All data (DB, files, backups) in me-riyadh-1 for PDPL data-residency alignment.

---

## 12. UI and styling

- Clean, dense, professional. Navy primary (`#0B1F3A`), gold accent (`#C9A227`), neutral grays. Light theme only in v1.
- Status colors (consistent everywhere): Not Started = gray, In Progress = blue, Ready for Review = amber, Approved = green, Not Applicable = muted strike.
- Font: Inter for Latin; IBM Plex Sans Arabic for Arabic content. Every user-entered text field and display uses `dir="auto"`.
- Desktop-first (1280px+). Must remain usable on a tablet; phone is read-only friendly.
- Dates shown as `DD MMM YYYY`, time zone **Asia/Riyadh** everywhere.

---

## 13. Environment variables (`.env.example`)

```
DATABASE_URL=postgresql://rh:rh@localhost:5432/rh
APP_URL=http://localhost:3000
SESSION_PEPPER=change-me-32-bytes
OTP_PEPPER=change-me-32-bytes
BOOTSTRAP_ADMIN_EMAIL=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Readiness Hub <no-reply@example.com>"
S3_ENDPOINT=
S3_REGION=me-riyadh-1
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_BUCKET_EVIDENCE=rh-evidence
S3_BUCKET_BACKUPS=rh-backups
TZ=Asia/Riyadh
```

---

## 14. Repository layout

```
/app                 Next.js routes (login, (app)/..., api/...)
/components          UI components (ui/ = shadcn)
/lib                 auth, db, storage, email, readiness, normalize, search, audit
/lib/import          xlsx framework importer
/lib/export          xlsx engagement exporter
/worker              cron entrypoint (snapshots, digest, backups)
/prisma              schema.prisma, migrations, seed.ts, seed-perf.ts
/seed/frameworks     source XLSX templates
/tests/unit          vitest
/tests/e2e           playwright
/docs                BUILD_PLAN.md, DECISIONS.md, RUNBOOK.md
/deploy              Caddyfile, docker-compose.prod.yml, backup.sh
```
