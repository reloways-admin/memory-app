ALTER TABLE "comments" ADD COLUMN "personal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "personal" boolean DEFAULT false NOT NULL;