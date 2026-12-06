-- Two cards of one person made one: the card that went into another is kept here (lib/people-merge.ts).
-- One statement: all of it or none.
DO $$
BEGIN
CREATE TABLE "people_merged" (
	"id" text PRIMARY KEY NOT NULL,
	"into_id" text,
	"name" text NOT NULL,
	"names" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"relation" text,
	"about" text,
	"merged_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "people_merged" ADD CONSTRAINT "people_merged_into_id_people_id_fk" FOREIGN KEY ("into_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "people_merged" ADD CONSTRAINT "people_merged_merged_by_members_id_fk" FOREIGN KEY ("merged_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
END $$;
