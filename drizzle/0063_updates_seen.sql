-- "Updates" for admins (app/updates): when each last opened it, so what came after is new and the
-- bell in the top bar can count it. Empty until they first open it.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "members" ADD COLUMN "updates_seen_at" timestamp with time zone;
END $$;
