CREATE TABLE "mail_photos" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"memory_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mail_photos" ADD CONSTRAINT "mail_photos_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_photos_expires" ON "mail_photos" USING btree ("expires_at");