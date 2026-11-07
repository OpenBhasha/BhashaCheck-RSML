import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./accounts";
import { tasks } from "./tasks";

export const jobStatus = pgEnum("job_status", ["queued", "running", "succeeded", "failed"]);

export const segmentationJobs = pgTable(
  "segmentation_jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    status: jobStatus().notNull().default("queued"),
    segmentsFound: integer(),
    error: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("segmentation_jobs_one_active_per_task")
      .on(t.taskId)
      .where(sql`${t.status} in ('queued', 'running')`),
    index("segmentation_jobs_status_created_idx").on(t.status, t.createdAt),
    check(
      "segmentation_jobs_finished_matches_status",
      sql`(${t.status} in ('succeeded', 'failed')) = (${t.finishedAt} is not null)`,
    ),
  ],
);
