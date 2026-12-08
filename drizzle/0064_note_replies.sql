-- Hearts and replies under the notes on the wall (components/NoteReplies.tsx), as on a memory:
-- a heart on a note, a reply under it, a heart on a reply. Each heart is one per member, shown with
-- names, never a count. All of it goes with its note; hearts go with their member.
-- One statement: all or none.
DO $$
BEGIN
CREATE TABLE "note_comment_hearts" (
	"comment_id" text NOT NULL,
	"member_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "note_comment_hearts_comment_id_member_id_pk" PRIMARY KEY("comment_id","member_id")
);
CREATE TABLE "note_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"note_id" text NOT NULL,
	"member_id" text,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone
);
CREATE TABLE "note_hearts" (
	"note_id" text NOT NULL,
	"member_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "note_hearts_note_id_member_id_pk" PRIMARY KEY("note_id","member_id")
);
ALTER TABLE "note_comment_hearts" ADD CONSTRAINT "note_comment_hearts_comment_id_note_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."note_comments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "note_comment_hearts" ADD CONSTRAINT "note_comment_hearts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "note_comments" ADD CONSTRAINT "note_comments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "note_hearts" ADD CONSTRAINT "note_hearts_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "note_hearts" ADD CONSTRAINT "note_hearts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "note_comments_note" ON "note_comments" USING btree ("note_id");
END $$;
