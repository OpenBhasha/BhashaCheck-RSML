import type { MemberRole } from "@bhashacheck/contracts";
import { and, eq } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { projectMembers, tasks, taskViewers } from "../../db/schema";

export async function findMemberRoles(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<MemberRole[] | undefined> {
  const [member] = await executor
    .select({ roles: projectMembers.roles })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  return member?.roles;
}

export async function listRolesOfUser(
  executor: Executor,
  userId: string,
): Promise<{ projectId: string; roles: MemberRole[] }[]> {
  return executor
    .select({ projectId: projectMembers.projectId, roles: projectMembers.roles })
    .from(projectMembers)
    .where(eq(projectMembers.userId, userId));
}

export async function isTaskViewer(
  executor: Executor,
  taskId: string,
  userId: string,
): Promise<boolean> {
  const [viewer] = await executor
    .select({ taskId: taskViewers.taskId })
    .from(taskViewers)
    .where(and(eq(taskViewers.taskId, taskId), eq(taskViewers.userId, userId)));
  return viewer !== undefined;
}

export async function listSharedProjectIds(executor: Executor, userId: string): Promise<string[]> {
  const rows = await executor
    .selectDistinct({ projectId: tasks.projectId })
    .from(taskViewers)
    .innerJoin(tasks, eq(tasks.id, taskViewers.taskId))
    .where(eq(taskViewers.userId, userId));
  return rows.map((row) => row.projectId);
}
