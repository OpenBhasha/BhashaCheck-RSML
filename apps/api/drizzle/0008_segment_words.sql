ALTER TABLE "segments" ADD COLUMN "words" integer;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "draft_rsml" text;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "draft_words" integer;--> statement-breakpoint
ALTER TABLE "segments" ADD COLUMN "word_errors" integer;