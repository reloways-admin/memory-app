CREATE TABLE "translations" (
	"kind" text NOT NULL,
	"source_id" text NOT NULL,
	"lang" text NOT NULL,
	"source_hash" text NOT NULL,
	"source_lang" text,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translations_kind_source_id_lang_pk" PRIMARY KEY("kind","source_id","lang")
);
