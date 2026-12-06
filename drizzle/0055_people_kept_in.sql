-- Someone a member said is in a photo though no face of theirs is named there (lib/face-fix.ts).
-- One statement: all or none.
DO $$
BEGIN
CREATE TABLE "people_kept_in" (
	"memory_id" text NOT NULL,
	"person_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_kept_in_memory_id_person_id_pk" PRIMARY KEY("memory_id","person_id")
);
ALTER TABLE "people_kept_in" ADD CONSTRAINT "people_kept_in_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "people_kept_in" ADD CONSTRAINT "people_kept_in_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
END $$;
