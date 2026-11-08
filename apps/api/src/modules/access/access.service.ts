import type { ProjectAccess } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import type { PublicUser } from "../users/users.repository";
import { isProjectMember } from "./access.repository";

export type AccessService = {
  projectAccess: (projectId: string, user: PublicUser) => Promise<ProjectAccess | null>;
  taskAccess: (
    task: { projectId: string; assigneeId: string | null },
    user: PublicUser,
  ) => Promise<ProjectAccess | null>;
};

export function accessForRole(user: PublicUser): ProjectAccess {
  return user.role === "annotator" ? "annotate" : "manage";
}

export function createAccessService({ db }: { db: Db }): AccessService {
  async function projectAccess(projectId: string, user: PublicUser): Promise<ProjectAccess | null> {
    if (user.role === "super_admin") return "manage";
    return (await isProjectMember(db, projectId, user.id)) ? accessForRole(user) : null;
  }

  return {
    projectAccess,
    taskAccess: async (task, user) => {
      const access = await projectAccess(task.projectId, user);
      if (access === "annotate" && task.assigneeId !== user.id) return null;
      return access;
    },
  };
}
