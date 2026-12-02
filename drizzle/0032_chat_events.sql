CREATE TABLE "event_inbox" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"from_day" text NOT NULL,
	"to_day" text NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"why" text,
	"place" text,
	"chat_app" text NOT NULL,
	"chat_name" text,
	"asked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_inbox" ADD CONSTRAINT "event_inbox_owner_id_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_inbox_owner" ON "event_inbox" USING btree ("owner_id");