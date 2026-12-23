ALTER TABLE "users" ADD COLUMN "is_root" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "users" SET "is_root" = true WHERE "id" = (SELECT "id" FROM "users" WHERE "role" = 'super_admin' AND "status" = 'approved' ORDER BY "approved_at", "created_at", "id" LIMIT 1);--> statement-breakpoint
CREATE UNIQUE INDEX "users_single_root" ON "users" USING btree ("is_root") WHERE "users"."is_root";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_root_is_active_super_admin" CHECK (not "users"."is_root" or ("users"."role" = 'super_admin' and "users"."status" = 'approved'));