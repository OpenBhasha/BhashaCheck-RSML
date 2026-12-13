import type { MemberUser } from "@bhashacheck/contracts";
import { and, asc, eq, getTableColumns, inArray, ne, notExists, sql } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { projectMembers, tasks, taskViewers, users } from "../../db/schema";

export type TaskViewerRecord = { user: MemberUser; addedAt: Date };

const userColumns = {
  id: getTableColumns(users).id,
  name: getTableColumns(users).name,
  email: getTableColumns(users).email,
  role: getTableColumns(users).role,
  status: getTableColumns(users).status,
};

const viewerColumns = { user: userColumns, addedAt: taskViewers.addedAt };

export async function listViewers(executor: Executor, taskId: string): Promise<TaskViewerRecord[]> {
  return executor
    .select(viewerColumns)
    .from(taskViewers)
    .innerJoin(users, eq(users.id, taskViewers.userId))
    .where(eq(taskViewers.taskId, taskId))
    .orderBy(asc(users.name));
}

export async function listViewerCandidates(
  executor: Executor,
  projectId: string,
): Promise<MemberUser[]> {
  return executor
    .select(userColumns)
    .from(users)
    .where(
      and(
        eq(users.status, "approved"),
        ne(users.role, "super_admin"),
        notExists(
          executor
            .select({ one: sql`1` })
            .from(projectMembers)
            .where(
              and(
                eq(projectMembers.userId, users.id),
                eq(projectMembers.projectId, projectId),
                sql`'admin' = any(${projectMembers.roles})`,
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(users.name));
}

export async function insertViewer(
  executor: Executor,
  values: typeof taskViewers.$inferInsert,
): Promise<void> {
  await executor.insert(taskViewers).values(values).onConflictDoNothing();
}

export async function deleteViewer(
  executor: Executor,
  taskId: string,
  userId: string,
): Promise<boolean> {
  const deleted = await executor
    .delete(taskViewers)
    .where(and(eq(taskViewers.taskId, taskId), eq(taskViewers.userId, userId)))
    .returning({ userId: taskViewers.userId });
  return deleted.length === 1;
}

export async function deleteProjectViewer(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<void> {
  await executor
    .delete(taskViewers)
    .where(
      and(
        eq(taskViewers.userId, userId),
        inArray(
          taskViewers.taskId,
          executor.select({ id: tasks.id }).from(tasks).where(eq(tasks.projectId, projectId)),
        ),
      ),
    );
}
