CREATE TYPE "public"."member_role" AS ENUM('admin', 'annotator', 'reviewer');--> statement-breakpoint
CREATE TYPE "public"."task_stage" AS ENUM('transcription', 'verification');--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_assignee_matches_status";--> statement-breakpoint
ALTER TABLE "project_members" ADD COLUMN "role" "member_role";--> statement-breakpoint
UPDATE "project_members" SET "role" = CASE WHEN "users"."role" = 'admin' THEN 'admin'::"member_role" ELSE 'annotator'::"member_role" END FROM "users" WHERE "users"."id" = "project_members"."user_id";--> statement-breakpoint
ALTER TABLE "project_members" ALTER COLUMN "role" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "stage" "task_stage" DEFAULT 'transcription' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "reviewer_id" uuid;--> statement-breakpoint
UPDATE "tasks" SET "stage" = 'verification', "status" = 'unassigned', "completed_at" = NULL WHERE "status" = 'completed';--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_reviewer_status_idx" ON "tasks" USING btree ("reviewer_id","status");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_worker_matches_status" CHECK (case when "tasks"."stage" = 'transcription' then ("tasks"."status" = 'unassigned') = ("tasks"."assignee_id" is null) else "tasks"."assignee_id" is not null and ("tasks"."status" = 'unassigned') = ("tasks"."reviewer_id" is null) end);--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completed_after_verification" CHECK ("tasks"."status" <> 'completed' or "tasks"."stage" = 'verification');
