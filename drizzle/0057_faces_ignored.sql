-- A face a member said is someone they don't know (lib/face-fix.ts): never asked about, grouped or named.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "faces" ADD COLUMN "ignored" boolean DEFAULT false NOT NULL;
END $$;
