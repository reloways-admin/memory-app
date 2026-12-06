CREATE TABLE "face_trial_scans" (
	"memory_id" text PRIMARY KEY NOT NULL,
	"faces" integer NOT NULL,
	"ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "face_trials" (
	"id" text PRIMARY KEY NOT NULL,
	"memory_id" text NOT NULL,
	"box" jsonb NOT NULL,
	"points" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"pattern" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "face_trial_scans" ADD CONSTRAINT "face_trial_scans_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "face_trials" ADD CONSTRAINT "face_trials_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "face_trials_memory" ON "face_trials" USING btree ("memory_id");