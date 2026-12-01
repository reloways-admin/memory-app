ALTER TABLE "members" ADD COLUMN "person_id" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "relation_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_person_id_unique" UNIQUE("person_id");