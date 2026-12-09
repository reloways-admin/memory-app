ALTER TABLE "slideshows" ADD COLUMN "opening" text;--> statement-breakpoint
ALTER TABLE "slideshows" ADD COLUMN "opening_photo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "slideshows" ADD COLUMN "first_id" text;--> statement-breakpoint
ALTER TABLE "slideshows" ADD COLUMN "last_id" text;--> statement-breakpoint
ALTER TABLE "slideshows" ADD CONSTRAINT "slideshows_first_id_memories_id_fk" FOREIGN KEY ("first_id") REFERENCES "public"."memories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slideshows" ADD CONSTRAINT "slideshows_last_id_memories_id_fk" FOREIGN KEY ("last_id") REFERENCES "public"."memories"("id") ON DELETE set null ON UPDATE no action;