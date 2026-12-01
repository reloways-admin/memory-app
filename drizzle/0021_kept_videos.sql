ALTER TABLE "inbox" ADD COLUMN "kind" text DEFAULT 'photo' NOT NULL;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "video_path" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD COLUMN "duration" double precision;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "video_path" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "duration" double precision;