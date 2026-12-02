CREATE TABLE "link_inbox" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" text NOT NULL,
	"chat_app" text NOT NULL,
	"chat_name" text,
	"sent_at" timestamp,
	"sender" text,
	"date" text,
	"approx" boolean DEFAULT false NOT NULL,
	"date_basis" text,
	"words" text,
	"place" text,
	"why" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "link_inbox" ADD CONSTRAINT "link_inbox_owner_id_members_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "link_inbox_owner" ON "link_inbox" USING btree ("owner_id");