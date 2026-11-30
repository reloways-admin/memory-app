ALTER TABLE "members" ADD COLUMN "invited_by" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "founder_public" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "onboarding_dismissed" boolean DEFAULT false NOT NULL;