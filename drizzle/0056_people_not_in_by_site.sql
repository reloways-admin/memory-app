-- Who the site took off a photo's "Who's in the photo" by itself (lib/face-fix.ts), to show and put back.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "people_not_in" ADD COLUMN "by_site" boolean DEFAULT false NOT NULL;
END $$;
