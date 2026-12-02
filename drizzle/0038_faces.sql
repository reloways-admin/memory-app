CREATE TABLE "face_scans" (
	"memory_id" text PRIMARY KEY NOT NULL,
	"faces" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "faces" (
	"id" text PRIMARY KEY NOT NULL,
	"memory_id" text NOT NULL,
	"box" jsonb NOT NULL,
	"pattern" jsonb NOT NULL,
	"score" double precision,
	"person_id" text,
	"named_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "faces_not" (
	"face_id" text NOT NULL,
	"person_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "faces_not_face_id_person_id_pk" PRIMARY KEY("face_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "face_opt_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "faces_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "face_scans" ADD CONSTRAINT "face_scans_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faces" ADD CONSTRAINT "faces_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faces" ADD CONSTRAINT "faces_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faces" ADD CONSTRAINT "faces_named_by_members_id_fk" FOREIGN KEY ("named_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faces_not" ADD CONSTRAINT "faces_not_face_id_faces_id_fk" FOREIGN KEY ("face_id") REFERENCES "public"."faces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faces_not" ADD CONSTRAINT "faces_not_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "faces_memory" ON "faces" USING btree ("memory_id");--> statement-breakpoint
CREATE INDEX "faces_person" ON "faces" USING btree ("person_id");