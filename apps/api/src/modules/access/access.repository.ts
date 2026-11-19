import type { MemberRole } from "@bhashacheck/contracts";
import { and, eq } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { projectMembers } from "../../db/schema";

export async function findMemberRole(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<MemberRole | undefined> {
  const [member] = await executor
    .select({ role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  return member?.role;
}
