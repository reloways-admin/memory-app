-- A heart on a comment (components/Comments.tsx): one per member per comment, shown with names
-- under it, never a count. Gone with its comment or its member.
-- One statement: all or none.
DO $$
BEGIN
CREATE TABLE "comment_hearts" (
	"comment_id" text NOT NULL,
	"member_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comment_hearts_comment_id_member_id_pk" PRIMARY KEY("comment_id","member_id")
);
ALTER TABLE "comment_hearts" ADD CONSTRAINT "comment_hearts_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "comment_hearts" ADD CONSTRAINT "comment_hearts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;
END $$;
