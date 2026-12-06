-- A note put right after it was written (app/actions.ts editNote): when, and by whom.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "notes" ADD COLUMN "edited_at" timestamp with time zone;
ALTER TABLE "notes" ADD COLUMN "edited_by" text;
ALTER TABLE "notes" ADD CONSTRAINT "notes_edited_by_members_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
END $$;
