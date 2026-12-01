CREATE TYPE "public"."client_status" AS ENUM('ACTIVE', 'ON_HOLD', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."doc_status" AS ENUM('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'SUPERSEDED');--> statement-breakpoint
CREATE TYPE "public"."engagement_status" AS ENUM('PLANNING', 'ACTIVE', 'AUDIT_SCHEDULED', 'CERTIFIED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."it_scope" AS ENUM('IT', 'IT_OT', 'OT', 'SUPPORTING', 'NON_IT');--> statement-breakpoint
CREATE TYPE "public"."item_kind" AS ENUM('DOCUMENT', 'CERTIFICATE', 'TECH_EVIDENCE');--> statement-breakpoint
CREATE TYPE "public"."item_status" AS ENUM('NOT_STARTED', 'IN_PROGRESS', 'READY_FOR_REVIEW', 'APPROVED', 'NOT_APPLICABLE');--> statement-breakpoint
CREATE TYPE "public"."priority" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('TODO', 'DOING', 'BLOCKED', 'DONE');--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text,
	"client_id" text,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"action" text NOT NULL,
	"diff" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admins" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "admins_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "client_contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"name" text NOT NULL,
	"role" text,
	"email" text,
	"phone" text
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_ar" text,
	"slug" text NOT NULL,
	"short_code" text NOT NULL,
	"sector" text,
	"status" "client_status" DEFAULT 'ACTIVE' NOT NULL,
	"notes" text,
	"search_text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clients_slug_unique" UNIQUE("slug"),
	CONSTRAINT "clients_short_code_unique" UNIQUE("short_code")
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"body" text NOT NULL,
	"author_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"version_no" integer NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"note" text,
	"uploaded_by_id" text NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"engagement_id" text,
	"title" text NOT NULL,
	"category" text,
	"status" "doc_status" DEFAULT 'DRAFT' NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"current_version_id" text,
	"search_text" text DEFAULT '' NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engagements" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"framework_id" text NOT NULL,
	"name" text NOT NULL,
	"status" "engagement_status" DEFAULT 'PLANNING' NOT NULL,
	"start_date" timestamp with time zone,
	"target_date" timestamp with time zone,
	"audit_date" timestamp with time zone,
	"certification_body" text,
	"lead_admin_id" text,
	"search_text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "framework_domains" (
	"id" text PRIMARY KEY NOT NULL,
	"framework_id" text NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "frameworks" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"version" text NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "frameworks_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "item_evidence" (
	"item_id" text NOT NULL,
	"document_id" text NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_evidence_item_id_document_id_pk" PRIMARY KEY("item_id","document_id")
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" text PRIMARY KEY NOT NULL,
	"engagement_id" text NOT NULL,
	"template_id" text,
	"kind" "item_kind" NOT NULL,
	"domain_number" integer,
	"domain_name" text,
	"ref" text,
	"title" text NOT NULL,
	"doc_type" text,
	"classification" text,
	"it_scope" "it_scope" DEFAULT 'IT' NOT NULL,
	"related_frameworks" text,
	"owner_text" text,
	"owner_contact_id" text,
	"assignee_admin_id" text,
	"status" "item_status" DEFAULT 'NOT_STARTED' NOT NULL,
	"priority" "priority" DEFAULT 'MEDIUM' NOT NULL,
	"due_date" timestamp with time zone,
	"gap_action" text,
	"notes" text,
	"screenshots_required" boolean DEFAULT false NOT NULL,
	"mgmt_approval_required" boolean DEFAULT false NOT NULL,
	"mgmt_approved_at" timestamp with time zone,
	"issuer" text,
	"issue_date" timestamp with time zone,
	"expiry_date" timestamp with time zone,
	"system" text,
	"company_name_visible" boolean,
	"evidence_date_visible" boolean,
	"search_text" text DEFAULT '' NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "otp_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"consumed_at" timestamp with time zone,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pinned_clients" (
	"admin_id" text NOT NULL,
	"client_id" text NOT NULL,
	CONSTRAINT "pinned_clients_admin_id_client_id_pk" PRIMARY KEY("admin_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "rate_hits" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "readiness_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"engagement_id" text NOT NULL,
	"date" date NOT NULL,
	"readiness" real NOT NULL,
	"approved_pct" real NOT NULL,
	"counts" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recent_views" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"label" text NOT NULL,
	"href" text NOT NULL,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_templates" (
	"id" text PRIMARY KEY NOT NULL,
	"framework_id" text NOT NULL,
	"domain_id" text,
	"kind" "item_kind" NOT NULL,
	"ref" text,
	"title" text NOT NULL,
	"doc_type" text,
	"classification" text,
	"it_scope" "it_scope" DEFAULT 'IT' NOT NULL,
	"related_frameworks" text,
	"default_owner" text,
	"screenshots_required" boolean DEFAULT false NOT NULL,
	"mgmt_approval_required" boolean DEFAULT false NOT NULL,
	"issuer" text,
	"system" text,
	"guidance" text,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_id" text NOT NULL,
	"name" text NOT NULL,
	"href" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"admin_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" text,
	"user_agent" text,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"engagement_id" text,
	"item_id" text,
	"title" text NOT NULL,
	"description" text,
	"assignee_admin_id" text,
	"status" "task_status" DEFAULT 'TODO' NOT NULL,
	"priority" "priority" DEFAULT 'MEDIUM' NOT NULL,
	"due_date" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"search_text" text DEFAULT '' NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client_contacts" ADD CONSTRAINT "client_contacts_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_framework_id_frameworks_id_fk" FOREIGN KEY ("framework_id") REFERENCES "public"."frameworks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "framework_domains" ADD CONSTRAINT "framework_domains_framework_id_frameworks_id_fk" FOREIGN KEY ("framework_id") REFERENCES "public"."frameworks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_evidence" ADD CONSTRAINT "item_evidence_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_evidence" ADD CONSTRAINT "item_evidence_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_template_id_requirement_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."requirement_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_owner_contact_id_client_contacts_id_fk" FOREIGN KEY ("owner_contact_id") REFERENCES "public"."client_contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pinned_clients" ADD CONSTRAINT "pinned_clients_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pinned_clients" ADD CONSTRAINT "pinned_clients_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readiness_snapshots" ADD CONSTRAINT "readiness_snapshots_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recent_views" ADD CONSTRAINT "recent_views_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_templates" ADD CONSTRAINT "requirement_templates_framework_id_frameworks_id_fk" FOREIGN KEY ("framework_id") REFERENCES "public"."frameworks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requirement_templates" ADD CONSTRAINT "requirement_templates_domain_id_framework_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."framework_domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "act_client_idx" ON "activity_log" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "act_created_idx" ON "activity_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "comment_entity_idx" ON "comments" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dv_unique" ON "document_versions" USING btree ("document_id","version_no");--> statement-breakpoint
CREATE INDEX "doc_client_idx" ON "documents" USING btree ("client_id","updated_at");--> statement-breakpoint
CREATE INDEX "eng_client_idx" ON "engagements" USING btree ("client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fd_unique" ON "framework_domains" USING btree ("framework_id","number");--> statement-breakpoint
CREATE INDEX "item_eng_status_idx" ON "items" USING btree ("engagement_id","status");--> statement-breakpoint
CREATE INDEX "item_due_idx" ON "items" USING btree ("due_date");--> statement-breakpoint
CREATE INDEX "item_expiry_idx" ON "items" USING btree ("expiry_date");--> statement-breakpoint
CREATE INDEX "otp_email_idx" ON "otp_codes" USING btree ("email","created_at");--> statement-breakpoint
CREATE INDEX "rate_key_idx" ON "rate_hits" USING btree ("key","at");--> statement-breakpoint
CREATE UNIQUE INDEX "snap_unique" ON "readiness_snapshots" USING btree ("engagement_id","date");--> statement-breakpoint
CREATE INDEX "recent_admin_idx" ON "recent_views" USING btree ("admin_id","viewed_at");--> statement-breakpoint
CREATE INDEX "rt_fw_idx" ON "requirement_templates" USING btree ("framework_id","sort_order");--> statement-breakpoint
CREATE INDEX "task_assignee_idx" ON "tasks" USING btree ("assignee_admin_id","status");