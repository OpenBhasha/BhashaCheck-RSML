import type { MemberRole } from "@bhashacheck/contracts";
import { and, eq } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { projectMembers } from "../../db/schema";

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
