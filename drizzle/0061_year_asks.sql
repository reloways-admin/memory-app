-- Asking the family which year photos of printed photos are from (/years, lib/years.ts): a photo of a
-- photo keeps that mark and the AI's year for the picture inside; each person asked gets one ask, its
-- photos with their answers; and a memory remembers who in the family gave its year.
-- One statement: all or none.
DO $$
BEGIN
CREATE TABLE "year_asks" (
	"id" text PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"asked_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
CREATE TABLE "year_answers" (
	"ask_id" text NOT NULL,
	"memory_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"shown_year" integer,
	"answer" text,
	"year" integer,
	"outcome" text,
	"before" jsonb,
	CONSTRAINT "year_answers_ask_id_memory_id_pk" PRIMARY KEY("ask_id","memory_id")
);
ALTER TABLE "memories" ADD COLUMN "reprint" boolean DEFAULT false NOT NULL;
ALTER TABLE "memories" ADD COLUMN "inside_year" integer;
ALTER TABLE "memories" ADD COLUMN "year_by" text;
ALTER TABLE "year_answers" ADD CONSTRAINT "year_answers_ask_id_year_asks_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."year_asks"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "year_answers" ADD CONSTRAINT "year_answers_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "year_asks" ADD CONSTRAINT "year_asks_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "year_asks" ADD CONSTRAINT "year_asks_asked_by_members_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "memories" ADD CONSTRAINT "memories_year_by_members_id_fk" FOREIGN KEY ("year_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
CREATE INDEX "year_answers_memory" ON "year_answers" USING btree ("memory_id");
CREATE INDEX "year_asks_member" ON "year_asks" USING btree ("member_id");
END $$;
