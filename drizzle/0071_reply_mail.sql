ALTER TABLE "members" ADD COLUMN "reply_mail_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "heart_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "heart_mail_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "note_comments" ADD COLUMN "to_member_id" text;--> statement-breakpoint
ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_to_member_id_members_id_fk" FOREIGN KEY ("to_member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;