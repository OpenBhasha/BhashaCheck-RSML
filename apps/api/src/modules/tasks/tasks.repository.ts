import type { TaskStatus } from "@bhashacheck/contracts";
import { and, asc, eq, getTableColumns, inArray, type SQL } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { single } from "../../db/rows";
import { projectMembers, projects, tasks, users } from "../../db/schema";

export type NewTask = typeof tasks.$inferInsert;
export type TaskPatch = Partial<Pick<NewTask, "name" | "status" | "assigneeId" | "completedAt">>;
export type TaskRecord = typeof tasks.$inferSelect & {
  assigneeName: string | null;
  projectName: string;
};

const recordColumns = {
  ...getTableColumns(tasks),
  assigneeName: users.name,
  projectName: projects.name,
};

function selectRecords(executor: Executor) {
  return executor
    .select(recordColumns)
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(users, eq(users.id, tasks.assigneeId));
}

export async function insertTask(executor: Executor, values: NewTask): Promise<string> {
  return single(await executor.insert(tasks).values(values).returning({ id: tasks.id })).id;
}

export async function findTaskRecord(
  executor: Executor,
  id: string,
): Promise<TaskRecord | undefined> {
  const [record] = await selectRecords(executor).where(eq(tasks.id, id));
  return record;
}

export async function listTaskRecords(
  executor: Executor,
  projectId: string,
  filter: { status?: TaskStatus | undefined; assigneeId?: string | undefined },
): Promise<TaskRecord[]> {
  const conditions: SQL[] = [eq(tasks.projectId, projectId)];
  if (filter.status) conditions.push(eq(tasks.status, filter.status));
  if (filter.assigneeId) conditions.push(eq(tasks.assigneeId, filter.assigneeId));
  return selectRecords(executor)
    .where(and(...conditions))
    .orderBy(asc(tasks.createdAt), asc(tasks.id));
}

export async function updateTask(
  executor: Executor,
  id: string,
  patch: TaskPatch,
  onlyIfStatusIn?: readonly TaskStatus[],
): Promise<boolean> {
  const conditions: SQL[] = [eq(tasks.id, id)];
  if (onlyIfStatusIn) conditions.push(inArray(tasks.status, [...onlyIfStatusIn]));
  const updated = await executor
    .update(tasks)
    .set(patch)
    .where(and(...conditions))
    .returning({ id: tasks.id });
  return updated.length === 1;
}

export async function deleteTask(executor: Executor, id: string): Promise<string | undefined> {
  const [deleted] = await executor
    .delete(tasks)
    .where(eq(tasks.id, id))
    .returning({ storageKey: tasks.audioStorageKey });
  return deleted?.storageKey;
}

export async function unassignUnfinishedTasks(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<number> {
  const unassigned = await executor
    .update(tasks)
    .set({ status: "unassigned", assigneeId: null })
    .where(
      and(
        eq(tasks.projectId, projectId),
        eq(tasks.assigneeId, userId),
        inArray(tasks.status, ["assigned", "in_progress"]),
      ),
    )
    .returning({ id: tasks.id });
  return unassigned.length;
}

export async function storageKeysForProject(
  executor: Executor,
  projectId: string,
): Promise<string[]> {
  const rows = await executor
    .select({ key: tasks.audioStorageKey })
    .from(tasks)
    .where(eq(tasks.projectId, projectId));
  return rows.map((row) => row.key);
}

export async function storageKeyInUse(executor: Executor, key: string): Promise<boolean> {
  return (await executor.$count(tasks, eq(tasks.audioStorageKey, key))) > 0;
}

export async function isAssignableAnnotator(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<boolean> {
  const [match] = await executor
    .select({ id: users.id })
    .from(users)
    .innerJoin(
      projectMembers,
      and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId)),
    )
    .where(and(eq(users.id, userId), eq(users.role, "annotator"), eq(users.status, "approved")))
    .limit(1);
  return match !== undefined;
}
