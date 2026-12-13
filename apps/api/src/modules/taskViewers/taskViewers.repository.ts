import type { MemberUser } from "@bhashacheck/contracts";
import { and, asc, eq, getTableColumns, inArray, ne, notExists, sql } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { projectMembers, tasks, taskViewers, users } from "../../db/schema";

export type TaskViewerRecord = { user: MemberUser; addedAt: Date };

type ViewedTask = {
  id: string;
  projectId: string;
  assigneeId: string | null;
  reviewerId: string | null;
};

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

export async function findViewer(
  executor: Executor,
  taskId: string,
  userId: string,
): Promise<TaskViewerRecord | undefined> {
  const [viewer] = await executor
    .select(viewerColumns)
    .from(taskViewers)
    .innerJoin(users, eq(users.id, taskViewers.userId))
    .where(and(eq(taskViewers.taskId, taskId), eq(taskViewers.userId, userId)));
  return viewer;
}

export async function findViewerAccount(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<(MemberUser & { projectAdmin: boolean }) | undefined> {
  const [account] = await executor
    .select({
      ...userColumns,
      projectAdmin: sql<boolean>`coalesce('admin' = any(${projectMembers.roles}), false)`,
    })
    .from(users)
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.userId, users.id), eq(projectMembers.projectId, projectId)),
    )
    .where(eq(users.id, userId));
  return account;
}

export async function listViewerCandidates(
  executor: Executor,
  task: ViewedTask,
): Promise<MemberUser[]> {
  const workers = [task.assigneeId, task.reviewerId].filter((id) => id !== null);
  return executor
    .select(userColumns)
    .from(users)
    .where(
      and(
        eq(users.status, "approved"),
        ne(users.role, "super_admin"),
        workers.length > 0 ? sql`not ${inArray(users.id, workers)}` : undefined,
        notExists(
          executor
            .select({ one: sql`1` })
            .from(projectMembers)
            .where(
              and(
                eq(projectMembers.userId, users.id),
                eq(projectMembers.projectId, task.projectId),
                sql`'admin' = any(${projectMembers.roles})`,
              ),
            ),
        ),
        notExists(
          executor
            .select({ one: sql`1` })
            .from(taskViewers)
            .where(and(eq(taskViewers.userId, users.id), eq(taskViewers.taskId, task.id))),
        ),
      ),
    )
    .orderBy(asc(users.name));
}

export async function insertViewer(
  executor: Executor,
  values: typeof taskViewers.$inferInsert,
): Promise<void> {
  await executor.insert(taskViewers).values(values);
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
