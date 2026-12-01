CREATE TABLE "slideshow_people" (
	"slideshow_id" text NOT NULL,
	"member_id" text NOT NULL,
	CONSTRAINT "slideshow_people_slideshow_id_member_id_pk" PRIMARY KEY("slideshow_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "slideshows" ADD COLUMN "visibility" text DEFAULT 'private' NOT NULL;--> statement-breakpoint
ALTER TABLE "slideshow_people" ADD CONSTRAINT "slideshow_people_slideshow_id_slideshows_id_fk" FOREIGN KEY ("slideshow_id") REFERENCES "public"."slideshows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slideshow_people" ADD CONSTRAINT "slideshow_people_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;