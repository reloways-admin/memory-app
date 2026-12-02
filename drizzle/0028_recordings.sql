ALTER TABLE "memories" ADD COLUMN "audio_path" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "peaks" jsonb;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "own_voice" boolean DEFAULT false NOT NULL;