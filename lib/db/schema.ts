import {
  pgTable, pgEnum, text, boolean, integer, timestamp, date, jsonb, primaryKey, index, uniqueIndex, real,
} from 'drizzle-orm/pg-core';
import { createId } from '@/lib/id';

import {
  ITEM_KINDS, ITEM_STATUSES, IT_SCOPES, PRIORITIES, CLIENT_STATUSES, ENGAGEMENT_STATUSES, DOC_STATUSES, TASK_STATUSES,
} from '@/lib/constants';

export * from '@/lib/constants';

export const itemKind = pgEnum('item_kind', ITEM_KINDS);
export const itemStatus = pgEnum('item_status', ITEM_STATUSES);
export const itScope = pgEnum('it_scope', IT_SCOPES);
export const priority = pgEnum('priority', PRIORITIES);
export const clientStatus = pgEnum('client_status', CLIENT_STATUSES);
export const engagementStatus = pgEnum('engagement_status', ENGAGEMENT_STATUSES);
export const docStatus = pgEnum('doc_status', DOC_STATUSES);
export const taskStatus = pgEnum('task_status', TASK_STATUSES);

const id = () => text('id').primaryKey().$defaultFn(createId);
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts('created_at').notNull().defaultNow();

export const admins = pgTable('admins', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdById: text('created_by_id'),
  createdAt: createdAt(),
  lastLoginAt: ts('last_login_at'),
});

export const otpCodes = pgTable('otp_codes', {
  id: id(),
  email: text('email').notNull(),
  codeHash: text('code_hash').notNull(),
  expiresAt: ts('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  consumedAt: ts('consumed_at'),
  ip: text('ip'),
  createdAt: createdAt(),
}, (t) => [index('otp_email_idx').on(t.email, t.createdAt)]);

export const rateHits = pgTable('rate_hits', {
  id: id(),
  key: text('key').notNull(),
  at: ts('at').notNull().defaultNow(),
}, (t) => [index('rate_key_idx').on(t.key, t.at)]);

export const sessions = pgTable('sessions', {
  id: id(),
  tokenHash: text('token_hash').notNull().unique(),
  adminId: text('admin_id').notNull().references(() => admins.id),
  createdAt: createdAt(),
  expiresAt: ts('expires_at').notNull(),
  lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  ip: text('ip'),
  userAgent: text('user_agent'),
  revokedAt: ts('revoked_at'),
});

export const frameworks = pgTable('frameworks', {
  id: id(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  version: text('version').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
});

export const frameworkDomains = pgTable('framework_domains', {
  id: id(),
  frameworkId: text('framework_id').notNull().references(() => frameworks.id),
  number: integer('number').notNull(),
  name: text('name').notNull(),
}, (t) => [uniqueIndex('fd_unique').on(t.frameworkId, t.number)]);

export const requirementTemplates = pgTable('requirement_templates', {
  id: id(),
  frameworkId: text('framework_id').notNull().references(() => frameworks.id),
  domainId: text('domain_id').references(() => frameworkDomains.id),
  kind: itemKind('kind').notNull(),
  ref: text('ref'),
  title: text('title').notNull(),
  docType: text('doc_type'),
  classification: text('classification'),
  itScope: itScope('it_scope').notNull().default('IT'),
  relatedFrameworks: text('related_frameworks'),
  defaultOwner: text('default_owner'),
  screenshotsRequired: boolean('screenshots_required').notNull().default(false),
  mgmtApprovalRequired: boolean('mgmt_approval_required').notNull().default(false),
  issuer: text('issuer'),
  system: text('system'),
  guidance: text('guidance'),
  sortOrder: integer('sort_order').notNull(),
}, (t) => [index('rt_fw_idx').on(t.frameworkId, t.sortOrder)]);

export const clients = pgTable('clients', {
  id: id(),
  name: text('name').notNull(),
  nameAr: text('name_ar'),
  slug: text('slug').notNull().unique(),
  shortCode: text('short_code').notNull().unique(),
  sector: text('sector'),
  status: clientStatus('status').notNull().default('ACTIVE'),
  notes: text('notes'),
  searchText: text('search_text').notNull().default(''),
  createdAt: createdAt(),
});

export const clientContacts = pgTable('client_contacts', {
  id: id(),
  clientId: text('client_id').notNull().references(() => clients.id),
  name: text('name').notNull(),
  role: text('role'),
  email: text('email'),
  phone: text('phone'),
});

export const engagements = pgTable('engagements', {
  id: id(),
  clientId: text('client_id').notNull().references(() => clients.id),
  frameworkId: text('framework_id').notNull().references(() => frameworks.id),
  name: text('name').notNull(),
  status: engagementStatus('status').notNull().default('PLANNING'),
  startDate: ts('start_date'),
  targetDate: ts('target_date'),
  auditDate: ts('audit_date'),
  certificationBody: text('certification_body'),
  leadAdminId: text('lead_admin_id'),
  searchText: text('search_text').notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('eng_client_idx').on(t.clientId)]);

export const items = pgTable('items', {
  id: id(),
  engagementId: text('engagement_id').notNull().references(() => engagements.id),
  templateId: text('template_id').references(() => requirementTemplates.id),
  kind: itemKind('kind').notNull(),
  domainNumber: integer('domain_number'),
  domainName: text('domain_name'),
  ref: text('ref'),
  title: text('title').notNull(),
  docType: text('doc_type'),
  classification: text('classification'),
  itScope: itScope('it_scope').notNull().default('IT'),
  relatedFrameworks: text('related_frameworks'),
  ownerText: text('owner_text'),
  ownerContactId: text('owner_contact_id').references(() => clientContacts.id),
  assigneeAdminId: text('assignee_admin_id'),
  status: itemStatus('status').notNull().default('NOT_STARTED'),
  priority: priority('priority').notNull().default('MEDIUM'),
  dueDate: ts('due_date'),
  gapAction: text('gap_action'),
  notes: text('notes'),
  screenshotsRequired: boolean('screenshots_required').notNull().default(false),
  mgmtApprovalRequired: boolean('mgmt_approval_required').notNull().default(false),
  mgmtApprovedAt: ts('mgmt_approved_at'),
  issuer: text('issuer'),
  issueDate: ts('issue_date'),
  expiryDate: ts('expiry_date'),
  system: text('system'),
  companyNameVisible: boolean('company_name_visible'),
  evidenceDateVisible: boolean('evidence_date_visible'),
  readyById: text('ready_by_id'),           // who marked it Ready for review (the approver must be someone else)
  readyAt: ts('ready_at'),
  approvedById: text('approved_by_id'),
  approvedAt: ts('approved_at'),
  searchText: text('search_text').notNull().default(''),
  sortOrder: integer('sort_order').notNull(),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [
  index('item_eng_status_idx').on(t.engagementId, t.status),
  index('item_due_idx').on(t.dueDate),
  index('item_expiry_idx').on(t.expiryDate),
]);

export const documents = pgTable('documents', {
  id: id(),
  clientId: text('client_id').notNull().references(() => clients.id),
  engagementId: text('engagement_id').references(() => engagements.id),
  title: text('title').notNull(),
  category: text('category'),
  status: docStatus('status').notNull().default('DRAFT'),
  tags: text('tags').array().notNull().default([]),
  currentVersionId: text('current_version_id'),
  searchText: text('search_text').notNull().default(''),
  createdById: text('created_by_id').notNull(),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('doc_client_idx').on(t.clientId, t.updatedAt)]);

export const documentVersions = pgTable('document_versions', {
  id: id(),
  documentId: text('document_id').notNull().references(() => documents.id),
  versionNo: integer('version_no').notNull(),
  storageKey: text('storage_key').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: text('sha256').notNull(),
  note: text('note'),
  uploadedById: text('uploaded_by_id').notNull(),
  uploadedAt: ts('uploaded_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('dv_unique').on(t.documentId, t.versionNo)]);

export const itemEvidence = pgTable('item_evidence', {
  itemId: text('item_id').notNull().references(() => items.id),
  documentId: text('document_id').notNull().references(() => documents.id),
  linkedAt: ts('linked_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.itemId, t.documentId] })]);

export const tasks = pgTable('tasks', {
  id: id(),
  clientId: text('client_id').notNull().references(() => clients.id),
  engagementId: text('engagement_id').references(() => engagements.id),
  itemId: text('item_id').references(() => items.id),
  title: text('title').notNull(),
  description: text('description'),
  assigneeAdminId: text('assignee_admin_id'),
  status: taskStatus('status').notNull().default('TODO'),
  priority: priority('priority').notNull().default('MEDIUM'),
  dueDate: ts('due_date'),
  completedAt: ts('completed_at'),
  searchText: text('search_text').notNull().default(''),
  createdById: text('created_by_id').notNull(),
  createdAt: createdAt(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('task_assignee_idx').on(t.assigneeAdminId, t.status)]);

export const comments = pgTable('comments', {
  id: id(),
  clientId: text('client_id').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  body: text('body').notNull(),
  authorId: text('author_id').notNull(),
  createdAt: createdAt(),
}, (t) => [index('comment_entity_idx').on(t.entityType, t.entityId)]);

export const activityLog = pgTable('activity_log', {
  id: id(),
  actorId: text('actor_id'),
  clientId: text('client_id'),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  action: text('action').notNull(),
  diff: jsonb('diff'),
  ip: text('ip'),
  createdAt: createdAt(),
}, (t) => [index('act_client_idx').on(t.clientId, t.createdAt), index('act_created_idx').on(t.createdAt)]);

export const readinessSnapshots = pgTable('readiness_snapshots', {
  id: id(),
  engagementId: text('engagement_id').notNull().references(() => engagements.id),
  date: date('date').notNull(),
  readiness: real('readiness').notNull(),
  approvedPct: real('approved_pct').notNull(),
  counts: jsonb('counts').notNull(),
}, (t) => [uniqueIndex('snap_unique').on(t.engagementId, t.date)]);

export const pinnedClients = pgTable('pinned_clients', {
  adminId: text('admin_id').notNull().references(() => admins.id),
  clientId: text('client_id').notNull().references(() => clients.id),
}, (t) => [primaryKey({ columns: [t.adminId, t.clientId] })]);

export const recentViews = pgTable('recent_views', {
  id: id(),
  adminId: text('admin_id').notNull().references(() => admins.id),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  label: text('label').notNull(),
  href: text('href').notNull(),
  viewedAt: ts('viewed_at').notNull().defaultNow(),
}, (t) => [index('recent_admin_idx').on(t.adminId, t.viewedAt)]);

export const savedViews = pgTable('saved_views', {
  id: id(),
  adminId: text('admin_id').notNull().references(() => admins.id),
  name: text('name').notNull(),
  href: text('href').notNull(),
  createdAt: createdAt(),
});

/** Key/value app settings. Secrets are stored AES-256-GCM encrypted in secretEnc, never in value. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  secretEnc: text('secret_enc'),
  updatedById: text('updated_by_id'),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Contracted vendors (certification bodies, auditors, testers, MSSPs). */
export const vendors = pgTable('vendors', {
  id: id(),
  name: text('name').notNull().unique(),
  contactName: text('contact_name'),
  email: text('email'),
  phone: text('phone'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
});

/** What a vendor delivers and how long it takes, per track. Service codes come from the requirements library. */
export const vendorServices = pgTable('vendor_services', {
  id: id(),
  vendorId: text('vendor_id').notNull().references(() => vendors.id),
  service: text('service').notNull(),
  standardDays: integer('standard_days').notNull(),
  fastDays: integer('fast_days').notNull(),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('vendor_service_unique').on(t.vendorId, t.service)]);

/** Per-engagement plan settings: track and the ISO running period confirmed by the certification body. */
export const engagementPlans = pgTable('engagement_plans', {
  engagementId: text('engagement_id').primaryKey().references(() => engagements.id),
  track: text('track').notNull().default('STANDARD'),
  isoOperatingDays: integer('iso_operating_days'),
  isoConfirmation: text('iso_confirmation'),
  /** Locked plan: { finish: ISO date, ends: { [ref]: ISO date } }. Forecast slip is measured against it. */
  baseline: jsonb('baseline'),
  baselineAt: ts('baseline_at'),
  baselineById: text('baseline_by_id'),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/** Which vendor delivers each service for an engagement. */
export const engagementVendors = pgTable('engagement_vendors', {
  engagementId: text('engagement_id').notNull().references(() => engagements.id),
  service: text('service').notNull(),
  vendorServiceId: text('vendor_service_id').notNull().references(() => vendorServices.id),
}, (t) => [primaryKey({ columns: [t.engagementId, t.service] })]);

/** Acceptance criteria ticked by our team for an item (index into the library entry's acceptance list). */
export const itemChecks = pgTable('item_checks', {
  itemId: text('item_id').notNull().references(() => items.id),
  criterion: integer('criterion').notNull(),
  checkedById: text('checked_by_id').notNull(),
  checkedAt: ts('checked_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.itemId, t.criterion] })]);

/** AI auditor review of an item's evidence. Advisory only: a person still approves. */
export const aiReviews = pgTable('ai_reviews', {
  id: id(),
  itemId: text('item_id').notNull().references(() => items.id),
  engagementId: text('engagement_id').notNull().references(() => engagements.id),
  verdict: text('verdict').notNull(),           // PASS | PARTIAL | FAIL | ERROR
  summary: text('summary').notNull(),
  findings: jsonb('findings').notNull(),         // { criteria: [...], checks: [...], redFlags: [...] }
  documentVersionIds: jsonb('document_version_ids').notNull(),
  model: text('model').notNull(),
  createdById: text('created_by_id').notNull(),
  createdAt: createdAt(),
}, (t) => [index('ai_review_item_idx').on(t.itemId, t.createdAt)]);
