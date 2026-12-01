ALTER TABLE "people" ADD COLUMN "names" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "names" jsonb DEFAULT '{}'::jsonb NOT NULL;