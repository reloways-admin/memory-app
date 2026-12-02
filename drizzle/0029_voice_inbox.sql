CREATE TABLE "voice_inbox" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"chat_app" text NOT NULL,
	"chat_name" text,
	"file_name" text,
	"audio_path" text NOT NULL,
	"bytes" integer NOT NULL,
	"duration" double precision,
	"peaks" jsonb,
	"file_hash" text,
	"sent_at" timestamp,
	"speaker" text,
	"own_voice" boolean DEFAULT false NOT NULL,
	"words" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "speaker" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "chat_name" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "chat_app" text;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "file_hash" text;--> statement-breakpoint
ALTER TABLE "voice_inbox" ADD CONSTRAINT "voice_inbox_owner_id_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voice_inbox_owner" ON "voice_inbox" USING btree ("owner_id");