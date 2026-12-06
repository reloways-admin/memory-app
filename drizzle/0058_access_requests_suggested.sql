-- A member's suggestion of someone to invite (app/suggest): who suggested them, and the invitation's language.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "access_requests" ADD COLUMN "suggested_by" text;
ALTER TABLE "access_requests" ADD COLUMN "lang" text;
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_suggested_by_members_id_fk" FOREIGN KEY ("suggested_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
END $$;
