ALTER TABLE "tasks" ALTER COLUMN "metadata" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "metadata" SET DATA TYPE json USING "metadata"::text::json;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "metadata" SET DEFAULT '{}'::json;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "attributes" json;--> statement-breakpoint
ALTER TABLE "segments" ALTER COLUMN "attributes" SET DEFAULT '{}'::json;
