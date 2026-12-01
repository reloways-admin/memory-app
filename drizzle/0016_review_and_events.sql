CREATE TABLE "event_titles" (
	"day" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"names" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source" text DEFAULT 'ai' NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "care" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "care_reason" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "held" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "place_id" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "person_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "event_titles" ADD CONSTRAINT "event_titles_updated_by_members_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox" ADD CONSTRAINT "inbox_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE set null ON UPDATE no action;