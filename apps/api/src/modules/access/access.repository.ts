import { and, eq } from "drizzle-orm";
import type { Executor } from "../../db/client";
import { projectMembers } from "../../db/schema";

export async function isProjectMember(
  executor: Executor,
  projectId: string,
  userId: string,
): Promise<boolean> {
  const count = await executor.$count(
    projectMembers,
    and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)),
  );
  return count > 0;
}
