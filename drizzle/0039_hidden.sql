ALTER TABLE "memories" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "memories" ADD COLUMN "hidden_by" text;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_hidden_by_members_id_fk" FOREIGN KEY ("hidden_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;