CREATE TABLE "slideshow_items" (
	"slideshow_id" text NOT NULL,
	"memory_id" text NOT NULL,
	"position" integer NOT NULL,
	"caption" text,
	CONSTRAINT "slideshow_items_slideshow_id_memory_id_pk" PRIMARY KEY("slideshow_id","memory_id")
);
--> statement-breakpoint
CREATE TABLE "slideshows" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"seconds" integer DEFAULT 6 NOT NULL,
	"show_words" boolean DEFAULT true NOT NULL,
	"show_dates" boolean DEFAULT true NOT NULL,
	"motion" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "slideshow_items" ADD CONSTRAINT "slideshow_items_slideshow_id_slideshows_id_fk" FOREIGN KEY ("slideshow_id") REFERENCES "public"."slideshows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slideshow_items" ADD CONSTRAINT "slideshow_items_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slideshows" ADD CONSTRAINT "slideshows_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "slideshow_items_order" ON "slideshow_items" USING btree ("slideshow_id","position");