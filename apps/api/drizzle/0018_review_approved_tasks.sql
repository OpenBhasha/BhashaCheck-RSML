UPDATE "segments" SET "reviewed" = true
FROM "tasks"
WHERE "segments"."task_id" = "tasks"."id" AND "tasks"."status" = 'completed';
