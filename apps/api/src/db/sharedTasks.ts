import { type SQL, sql } from "drizzle-orm";
import { tasks, taskViewers } from "./schema";

export function sharedWith(userId: string): SQL {
  return sql`exists (
    select 1 from ${taskViewers}
    where ${taskViewers}.task_id = ${tasks}.id and ${taskViewers}.user_id = ${userId}
  )`;
}
