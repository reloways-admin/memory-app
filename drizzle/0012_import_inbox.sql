CREATE TABLE "inbox" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"source" text NOT NULL,
	"file_name" text,
	"full_path" text NOT NULL,
	"thumb_path" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"taken_at" timestamp,
	"date" text,
	"approx" boolean DEFAULT false NOT NULL,
	"date_source" text,
	"lat" double precision,
	"lng" double precision,
	"phash" text,
	"chat_text" text,
	"chat_from" text,
	"words" text DEFAULT '' NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ai_note" text,
	"flag" text,
	"ai_done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "phash" text;--> statement-breakpoint
ALTER TABLE "inbox" ADD CONSTRAINT "inbox_owner_id_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbox_owner" ON "inbox" USING btree ("owner_id");