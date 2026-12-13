import type { MemberRole, ProjectAccess, TaskStage } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import type { PublicUser } from "../users/users.repository";
import {
  findMemberRoles,
  isTaskViewer,
  listRolesOfUser,
  listSharedProjectIds,
} from "./access.repository";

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
  viewsWholeProject: (projectId: string, userId: string) => Promise<boolean>;
  projectAccess: (projectId: string, user: PublicUser) => Promise<ProjectAccess | null>;
  taskAccess: (
    task: TaskWorkers & { id: string },
    user: PublicUser,
  ) => Promise<ProjectAccess | null>;
};

export function accessForMemberRoles(roles: readonly MemberRole[]): ProjectAccess {
  if (roles.includes("admin")) return "manage";
  if (roles.includes("annotator")) return "annotate";
  return roles.includes("reviewer") ? "review" : "view";
}

export function isStageWorker(task: TaskWorkers, userId: string): boolean {
  const worker = task.stage === "transcription" ? task.assigneeId : task.reviewerId;
  return worker === userId;
}

export function canWorkOn(task: TaskWorkers, access: ProjectAccess, userId: string): boolean {
  return access === "manage" || (access !== "view" && isStageWorker(task, userId));
}

function worksOn(task: TaskWorkers, userId: string): boolean {
  return task.assigneeId === userId || task.reviewerId === userId;
}

export function createAccessService({ db }: { db: Db }): AccessService {
  async function projectAccess(projectId: string, user: PublicUser): Promise<ProjectAccess | null> {
    if (user.role === "super_admin") return "manage";
    const roles = await findMemberRoles(db, projectId, user.id);
    if (roles) return accessForMemberRoles(roles);
    const shared = await listSharedProjectIds(db, user.id);
    return shared.includes(projectId) ? "view" : null;
  }

  return {
    projectAccess,
    viewsWholeProject: async (projectId, userId) =>
      (await findMemberRoles(db, projectId, userId))?.includes("viewer") ?? false,
    managedProjects: async (userId) =>
      (await listRolesOfUser(db, userId))
        .filter((member) => member.roles.includes("admin"))
        .map((member) => member.projectId),
    adminReach: async (adminId, userId) => {
      const [mine, theirs, viewing] = await Promise.all([
        listRolesOfUser(db, adminId),
        listRolesOfUser(db, userId),
        listSharedProjectIds(db, userId),
      ]);
      const run = new Set(
        mine.filter((member) => member.roles.includes("admin")).map((member) => member.projectId),
      );
      const works = theirs.some(
        (member) => run.has(member.projectId) && member.roles.some((role) => role !== "viewer"),
      );
      if (!works) return "none";
      const elsewhere = [...theirs.map((member) => member.projectId), ...viewing];
      return elsewhere.every((projectId) => run.has(projectId)) ? "all" : "some";
    },
    taskAccess: async (task, user) => {
      if (user.role === "super_admin") return "manage";
      const roles = await findMemberRoles(db, task.projectId, user.id);
      const level = roles ? accessForMemberRoles(roles) : null;
      if (level === "manage" || (level && level !== "view" && worksOn(task, user.id))) return level;
      if (roles?.includes("viewer")) return "view";
      return (await isTaskViewer(db, task.id, user.id)) ? "view" : null;
    },
  };
}
