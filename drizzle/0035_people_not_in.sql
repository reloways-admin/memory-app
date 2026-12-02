CREATE TABLE "people_not_in" (
	"memory_id" text NOT NULL,
	"person_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_not_in_memory_id_person_id_pk" PRIMARY KEY("memory_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "people_not_in" ADD CONSTRAINT "people_not_in_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_not_in" ADD CONSTRAINT "people_not_in_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;