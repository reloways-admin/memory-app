-- A member's name as each language writes it (lib/translate-run.ts namesLater), shown in the reader's language.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "members" ADD COLUMN "names" jsonb DEFAULT '{}'::jsonb NOT NULL;
END $$;
