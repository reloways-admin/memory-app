ALTER TABLE "inbox" ADD COLUMN "seen_place" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "place" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "place_names" jsonb;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "place_basis" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "place_done" boolean DEFAULT false NOT NULL;