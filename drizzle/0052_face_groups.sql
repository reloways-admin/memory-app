-- Faces that look alike are grouped (faces.group_id), the site may name by itself the people it is
-- sure of once an admin lets it (settings.faces_auto), and the last pass over all faces is kept
-- (face_sweeps). One statement: all of it or none.
DO $$
BEGIN
CREATE TABLE "face_sweeps" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"signature" text NOT NULL,
	"swept_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "faces" ADD COLUMN "group_id" text;
ALTER TABLE "settings" ADD COLUMN "faces_auto" boolean DEFAULT false NOT NULL;
CREATE INDEX "faces_group" ON "faces" USING btree ("group_id");
END $$;
