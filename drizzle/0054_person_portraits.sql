-- Each person's picture: a close-up cut from one photo (lib/portrait.ts). One statement: all or none.
DO $$
BEGIN
ALTER TABLE "people" ADD COLUMN "portrait" text;
ALTER TABLE "people" ADD COLUMN "portrait_from" text;
ALTER TABLE "people" ADD COLUMN "portrait_face_id" text;
ALTER TABLE "people" ADD COLUMN "portrait_manual" boolean DEFAULT false NOT NULL;
END $$;
