import type { MemberRole, ProjectAccess, TaskStage } from "@bhashacheck/contracts";
import type { Db } from "../../db/client";
import type { PublicUser } from "../users/users.repository";
import { findMemberRole } from "./access.repository";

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

const ACCESS_BY_MEMBER_ROLE: Record<MemberRole, ProjectAccess> = {
  admin: "manage",
  annotator: "annotate",
  reviewer: "review",
};

export function accessForMemberRole(role: MemberRole): ProjectAccess {
  return ACCESS_BY_MEMBER_ROLE[role];
}

export function isStageWorker(task: TaskWorkers, userId: string): boolean {
  const worker = task.stage === "transcription" ? task.assigneeId : task.reviewerId;
  return worker === userId;
}

export function canWorkOn(task: TaskWorkers, access: ProjectAccess, userId: string): boolean {
  return access === "manage" || isStageWorker(task, userId);
}

function seesTask(task: TaskWorkers, access: ProjectAccess, userId: string): boolean {
  if (access === "annotate") return task.assigneeId === userId;
  if (access === "review") return task.reviewerId === userId;
  return true;
}

export function createAccessService({ db }: { db: Db }): AccessService {
  async function projectAccess(projectId: string, user: PublicUser): Promise<ProjectAccess | null> {
    if (user.role === "super_admin") return "manage";
    const role = await findMemberRole(db, projectId, user.id);
    return role ? accessForMemberRole(role) : null;
  }

  return {
    projectAccess,
    taskAccess: async (task, user) => {
      const access = await projectAccess(task.projectId, user);
      return access && seesTask(task, access, user.id) ? access : null;
    },
  };
}
