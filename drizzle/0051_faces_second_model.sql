-- The site moves to the second face model (lib/face-model.ts), in one statement: all of it or none.
-- What the first model found and was told is kept as it was (faces_first, faces_not_first,
-- face_scans_first); faces then holds what the second model found (moved from face_trials), and
-- every name and "not them" goes to the second model's face at the same spot on the same photo.
DO $$
BEGIN
CREATE TABLE "face_scans_first" (
	"memory_id" text PRIMARY KEY NOT NULL,
	"faces" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE "face_waits" (
	"id" text PRIMARY KEY NOT NULL,
	"upload_id" text NOT NULL,
	"member_id" text NOT NULL,
	"box" jsonb NOT NULL,
	"points" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"pattern" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE "faces_first" (
	"id" text PRIMARY KEY NOT NULL,
	"memory_id" text NOT NULL,
	"box" jsonb NOT NULL,
	"pattern" jsonb NOT NULL,
	"score" double precision,
	"person_id" text,
	"named_by" text,
	"auto" boolean DEFAULT false NOT NULL,
	"added_who" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE "faces_not_first" (
	"face_id" text NOT NULL,
	"person_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "faces_not_first_face_id_person_id_pk" PRIMARY KEY("face_id","person_id")
);
ALTER TABLE "face_scans_first" ADD CONSTRAINT "face_scans_first_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "face_waits" ADD CONSTRAINT "face_waits_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "faces_first" ADD CONSTRAINT "faces_first_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "faces_first" ADD CONSTRAINT "faces_first_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "faces_first" ADD CONSTRAINT "faces_first_named_by_members_id_fk" FOREIGN KEY ("named_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "faces_not_first" ADD CONSTRAINT "faces_not_first_face_id_faces_first_id_fk" FOREIGN KEY ("face_id") REFERENCES "public"."faces_first"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "faces_not_first" ADD CONSTRAINT "faces_not_first_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "face_waits_upload" ON "face_waits" USING btree ("upload_id");
CREATE INDEX "faces_first_person" ON "faces_first" USING btree ("person_id");

-- 1. The first model's faces, answers and looks are kept as they were, and leave the live tables.
INSERT INTO "faces_first" ("id", "memory_id", "box", "pattern", "score", "person_id", "named_by", "auto", "added_who", "created_at")
	SELECT "id", "memory_id", "box", "pattern", "score", "person_id", "named_by", "auto", "added_who", "created_at" FROM "faces";
INSERT INTO "faces_not_first" ("face_id", "person_id", "created_at") SELECT "face_id", "person_id", "created_at" FROM "faces_not";
INSERT INTO "face_scans_first" ("memory_id", "faces", "created_at") SELECT "memory_id", "faces", "created_at" FROM "face_scans";
DELETE FROM "faces_not";
DELETE FROM "faces";
DELETE FROM "face_scans";

-- 2. The live tables take the second model's shape: its pattern is text (base64), with the face's points.
ALTER TABLE "faces" ALTER COLUMN "pattern" DROP NOT NULL;
ALTER TABLE "faces" ALTER COLUMN "pattern" SET DATA TYPE text USING NULL::text;
ALTER TABLE "faces" ADD COLUMN "points" jsonb;
ALTER TABLE "face_scans" ADD COLUMN "ms" integer;
ALTER TABLE "face_scans" ADD COLUMN "error" text;

-- 3. What the second model found during its trial moves in (only photos whose look ended).
INSERT INTO "face_scans" ("memory_id", "faces", "ms", "error", "created_at")
	SELECT "memory_id", "faces", "ms", "error", "created_at" FROM "face_trial_scans" WHERE "faces" >= 0;
INSERT INTO "faces" ("id", "memory_id", "box", "points", "pattern", "score", "created_at")
	SELECT t."id", t."memory_id", t."box", t."points", t."pattern", t."score", t."created_at"
	FROM "face_trials" t JOIN "face_scans" s ON s."memory_id" = t."memory_id";
DELETE FROM "face_trials";
DELETE FROM "face_trial_scans";

-- 4. Each of the first model's faces and the second's at the same spot: the pair that overlaps
-- most, for both (as lib/face-trial-eval.ts measured them), and at least SAME_SPOT (0.3).
CREATE TEMP TABLE "face_moves" ON COMMIT DROP AS
WITH o AS (
	SELECT "id", "memory_id", ("box"->>'x')::float8 AS x, ("box"->>'y')::float8 AS y, ("box"->>'w')::float8 AS w, ("box"->>'h')::float8 AS h FROM "faces_first"
), n AS (
	SELECT "id", "memory_id", ("box"->>'x')::float8 AS x, ("box"->>'y')::float8 AS y, ("box"->>'w')::float8 AS w, ("box"->>'h')::float8 AS h FROM "faces"
), c AS (
	SELECT o."id" AS old_id, n."id" AS new_id,
		GREATEST(0, LEAST(o.x + o.w, n.x + n.w) - GREATEST(o.x, n.x)) * GREATEST(0, LEAST(o.y + o.h, n.y + n.h) - GREATEST(o.y, n.y)) AS inter,
		o.w * o.h + n.w * n.h AS areas
	FROM o JOIN n ON n."memory_id" = o."memory_id"
), s AS (
	SELECT old_id, new_id, inter / NULLIF(areas - inter, 0) AS overlap FROM c WHERE inter > 0
), by_old AS (
	SELECT DISTINCT ON (old_id) old_id, new_id, overlap FROM s ORDER BY old_id, overlap DESC, new_id
), by_new AS (
	SELECT DISTINCT ON (new_id) new_id, old_id FROM s ORDER BY new_id, overlap DESC, old_id
)
SELECT by_old.old_id, by_old.new_id FROM by_old JOIN by_new ON by_new.new_id = by_old.new_id AND by_new.old_id = by_old.old_id
WHERE by_old.overlap >= 0.3;

-- 5. Every name goes with its face: who named it, whether the site did, whether it put them in "Who's in it".
UPDATE "faces" f SET "person_id" = o."person_id", "named_by" = o."named_by", "auto" = o."auto", "added_who" = o."added_who"
	FROM "face_moves" m JOIN "faces_first" o ON o."id" = m.old_id
	WHERE f."id" = m.new_id AND o."person_id" IS NOT NULL;

-- 6. A named face the second model didn't find stays, with its name and without a pattern: shown,
-- never compared. If the second model finds it later, it gets its pattern then (lib/face-job.ts).
INSERT INTO "faces" ("id", "memory_id", "box", "pattern", "points", "score", "person_id", "named_by", "auto", "added_who", "created_at")
	SELECT o."id", o."memory_id", o."box", NULL, NULL, o."score", o."person_id", o."named_by", o."auto", o."added_who", o."created_at"
	FROM "faces_first" o
	WHERE o."person_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "face_moves" m WHERE m.old_id = o."id")
	ON CONFLICT ("id") DO NOTHING;

-- 7. Every "not them" goes with its face too.
INSERT INTO "faces_not" ("face_id", "person_id", "created_at")
	SELECT m.new_id, a."person_id", a."created_at" FROM "faces_not_first" a JOIN "face_moves" m ON m.old_id = a."face_id"
	ON CONFLICT DO NOTHING;
INSERT INTO "faces_not" ("face_id", "person_id", "created_at")
	SELECT a."face_id", a."person_id", a."created_at" FROM "faces_not_first" a JOIN "faces" f ON f."id" = a."face_id"
	ON CONFLICT DO NOTHING;
END $$;
