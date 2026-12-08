-- Answers under a reply to a note on the wall (components/NoteReplies.tsx), one step in, as on
-- Facebook: `parent_id` is the reply answered, and its answers go with it. And each member's switch
-- for the email when someone replies to their note or answers their reply (lib/reply-mail.ts), on
-- until they turn it off.
-- One statement: all or none.
DO $$
BEGIN
ALTER TABLE "members" ADD COLUMN "reply_email" boolean DEFAULT true NOT NULL;
ALTER TABLE "note_comments" ADD COLUMN "parent_id" text;
ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_parent_id_note_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."note_comments"("id") ON DELETE cascade ON UPDATE no action;
END $$;
