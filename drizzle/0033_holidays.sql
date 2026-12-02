CREATE TABLE "holiday_skips" (
	"key" text PRIMARY KEY NOT NULL,
	"skipped_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "yearly_days" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"month" integer NOT NULL,
	"day" integer NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"status" text DEFAULT 'kept' NOT NULL,
	"source" text DEFAULT 'member' NOT NULL,
	"why" text,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_titles" ADD COLUMN "until" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "holiday_sets" jsonb;--> statement-breakpoint
ALTER TABLE "holiday_skips" ADD CONSTRAINT "holiday_skips_skipped_by_members_id_fk" FOREIGN KEY ("skipped_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yearly_days" ADD CONSTRAINT "yearly_days_added_by_members_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;