CREATE TYPE "public"."version_author_role" AS ENUM('annotator', 'reviewer', 'admin');--> statement-breakpoint
CREATE TYPE "public"."version_event" AS ENUM('submitted', 'approved', 'sent_back', 'restored');--> statement-breakpoint
CREATE TABLE "transcript_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"stage" "task_stage" NOT NULL,
	"event" "version_event" NOT NULL,
	"author_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"author_role" "version_author_role" NOT NULL,
	"annotator_id" uuid,
	"annotator_name" text,
	"reviewer_id" uuid,
	"reviewer_name" text,
	"message" text DEFAULT '' NOT NULL,
	"restored_from" integer,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"parent_sha256" text,
	"size_bytes" integer NOT NULL,
	"segment_count" integer NOT NULL,
	"verified_count" integer NOT NULL,
	"flagged_count" integer NOT NULL,
	"speaker_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_versions_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "transcript_versions_task_number_unique" UNIQUE("task_id","number"),
	CONSTRAINT "transcript_versions_number_positive" CHECK ("transcript_versions"."number" >= 1),
	CONSTRAINT "transcript_versions_message_length" CHECK (char_length("transcript_versions"."message") <= 500),
	CONSTRAINT "transcript_versions_sha256_hex" CHECK ("transcript_versions"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "transcript_versions_parent_sha256_hex" CHECK ("transcript_versions"."parent_sha256" is null or "transcript_versions"."parent_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "transcript_versions_restored_from_matches_event" CHECK (("transcript_versions"."event" = 'restored') = ("transcript_versions"."restored_from" is not null))
);
--> statement-breakpoint
ALTER TABLE "transcript_versions" ADD CONSTRAINT "transcript_versions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_versions" ADD CONSTRAINT "transcript_versions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_versions" ADD CONSTRAINT "transcript_versions_annotator_id_users_id_fk" FOREIGN KEY ("annotator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_versions" ADD CONSTRAINT "transcript_versions_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;