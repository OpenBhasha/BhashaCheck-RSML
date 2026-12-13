import type { MemberRole, ProjectAccess, TaskStage } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import type { PublicUser } from "../users/users.repository";
import { findMemberRoles, listRolesOfUser } from "./access.repository";

export type TaskWorkers = {
  projectId: string;
  stage: TaskStage;
  assigneeId: string | null;
  reviewerId: string | null;
};

export type AccountReach = "all" | "some" | "none";

export type AccessService = {
  adminReach: (adminId: string, userId: string) => Promise<AccountReach>;
  managedProjects: (userId: string) => Promise<string[]>;
  projectAccess: (projectId: string, user: PublicUser) => Promise<ProjectAccess | null>;
  taskAccess: (task: TaskWorkers, user: PublicUser) => Promise<ProjectAccess | null>;
};

export function accessForMemberRoles(roles: readonly MemberRole[]): ProjectAccess {
  if (roles.includes("admin")) return "manage";
  return roles.includes("annotator") ? "annotate" : "review";
}

export function isStageWorker(task: TaskWorkers, userId: string): boolean {
  const worker = task.stage === "transcription" ? task.assigneeId : task.reviewerId;
  return worker === userId;
}

export function canWorkOn(task: TaskWorkers, access: ProjectAccess, userId: string): boolean {
  return access === "manage" || isStageWorker(task, userId);
}

function seesTask(task: TaskWorkers, access: ProjectAccess, userId: string): boolean {
  return access === "manage" || task.assigneeId === userId || task.reviewerId === userId;
}

export function createAccessService({ db }: { db: Db }): AccessService {
  async function projectAccess(projectId: string, user: PublicUser): Promise<ProjectAccess | null> {
    if (user.role === "super_admin") return "manage";
    const roles = await findMemberRoles(db, projectId, user.id);
    return roles ? accessForMemberRoles(roles) : null;
  }

  return {
    projectAccess,
    managedProjects: async (userId) =>
      (await listRolesOfUser(db, userId))
        .filter((member) => member.roles.includes("admin"))
        .map((member) => member.projectId),
    adminReach: async (adminId, userId) => {
      const [mine, theirs] = await Promise.all([
        listRolesOfUser(db, adminId),
        listRolesOfUser(db, userId),
      ]);
      const run = new Set(
        mine.filter((member) => member.roles.includes("admin")).map((member) => member.projectId),
      );
      const shared = theirs.filter((member) => run.has(member.projectId)).length;
      if (shared === 0) return "none";
      return shared === theirs.length ? "all" : "some";
    },
    taskAccess: async (task, user) => {
      const access = await projectAccess(task.projectId, user);
      return access && seesTask(task, access, user.id) ? access : null;
    },
  };
}
