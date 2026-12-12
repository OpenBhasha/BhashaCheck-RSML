ALTER TYPE "public"."version_event" ADD VALUE 'edited';--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "pending_editor_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "pending_editor_role" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "pending_edit_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_pending_editor_id_users_id_fk" FOREIGN KEY ("pending_editor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;