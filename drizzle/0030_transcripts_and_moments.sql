CREATE TABLE "moment_inbox" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"chat_app" text NOT NULL,
	"chat_name" text,
	"title" text DEFAULT '' NOT NULL,
	"why" text,
	"care" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp,
	"thread" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "transcript" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "thread" jsonb;--> statement-breakpoint
ALTER TABLE "voice_inbox" ADD COLUMN "transcript" text;--> statement-breakpoint
ALTER TABLE "moment_inbox" ADD CONSTRAINT "moment_inbox_owner_id_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moment_inbox_owner" ON "moment_inbox" USING btree ("owner_id");