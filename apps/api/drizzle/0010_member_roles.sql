ALTER TABLE "project_members" ADD COLUMN "roles" "member_role"[];--> statement-breakpoint
UPDATE "project_members" SET "roles" = ARRAY["role"];--> statement-breakpoint
ALTER TABLE "project_members" ALTER COLUMN "roles" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_roles_not_empty" CHECK (cardinality("project_members"."roles") >= 1);