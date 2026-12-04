CREATE TABLE "engagement_plans" (
	"engagement_id" text PRIMARY KEY NOT NULL,
	"track" text DEFAULT 'STANDARD' NOT NULL,
	"iso_operating_days" integer,
	"iso_confirmation" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "engagement_vendors" (
	"engagement_id" text NOT NULL,
	"service" text NOT NULL,
	"vendor_service_id" text NOT NULL,
	CONSTRAINT "engagement_vendors_engagement_id_service_pk" PRIMARY KEY("engagement_id","service")
);
--> statement-breakpoint
CREATE TABLE "vendor_services" (
	"id" text PRIMARY KEY NOT NULL,
	"vendor_id" text NOT NULL,
	"service" text NOT NULL,
	"standard_days" integer NOT NULL,
	"fast_days" integer NOT NULL,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vendors" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"contact_name" text,
	"email" text,
	"phone" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendors_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "engagement_plans" ADD CONSTRAINT "engagement_plans_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_vendors" ADD CONSTRAINT "engagement_vendors_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_vendors" ADD CONSTRAINT "engagement_vendors_vendor_service_id_vendor_services_id_fk" FOREIGN KEY ("vendor_service_id") REFERENCES "public"."vendor_services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_services" ADD CONSTRAINT "vendor_services_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_service_unique" ON "vendor_services" USING btree ("vendor_id","service");