import type { MemberRole, ProjectAccess, TaskStage } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import type { PublicUser } from "../users/users.repository";
import { findMemberRoles } from "./access.repository";

export type TaskWorkers = {
  projectId: string;
  stage: TaskStage;
  assigneeId: string | null;
  reviewerId: string | null;
};

export type AccessService = {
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
    taskAccess: async (task, user) => {
      const access = await projectAccess(task.projectId, user);
      return access && seesTask(task, access, user.id) ? access : null;
    },
  };
}
