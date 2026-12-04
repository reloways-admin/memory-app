ALTER TABLE "members" ADD COLUMN "alert_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "alert_sent_at" timestamp with time zone;