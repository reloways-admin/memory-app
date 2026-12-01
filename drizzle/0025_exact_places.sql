CREATE TABLE "geo_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"spot" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "spot" jsonb;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "spot_done" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "spot" jsonb;