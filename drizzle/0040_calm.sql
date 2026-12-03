ALTER TABLE "memories" ADD COLUMN "calm" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "calm_why" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "calm_on" boolean DEFAULT false NOT NULL;