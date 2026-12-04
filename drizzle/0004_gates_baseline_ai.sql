CREATE TABLE "ai_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"engagement_id" text NOT NULL,
	"verdict" text NOT NULL,
	"summary" text NOT NULL,
	"findings" jsonb NOT NULL,
	"document_version_ids" jsonb NOT NULL,
	"model" text NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "item_checks" (
	"item_id" text NOT NULL,
	"criterion" integer NOT NULL,
	"checked_by_id" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_checks_item_id_criterion_pk" PRIMARY KEY("item_id","criterion")
);
--> statement-breakpoint
ALTER TABLE "engagement_plans" ADD COLUMN "baseline" jsonb;--> statement-breakpoint
ALTER TABLE "engagement_plans" ADD COLUMN "baseline_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "engagement_plans" ADD COLUMN "baseline_by_id" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "ready_by_id" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "approved_by_id" text;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_reviews" ADD CONSTRAINT "ai_reviews_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_reviews" ADD CONSTRAINT "ai_reviews_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_checks" ADD CONSTRAINT "item_checks_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_review_item_idx" ON "ai_reviews" USING btree ("item_id","created_at");