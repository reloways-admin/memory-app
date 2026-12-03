ALTER TABLE "members" ADD COLUMN "full_view" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "only_for" text[];