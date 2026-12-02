ALTER TABLE "members" ADD COLUMN "news_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "news_token" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "news_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "news_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_news_token_unique" UNIQUE("news_token");