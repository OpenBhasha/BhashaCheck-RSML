import type { MemberUser } from "@bhashacheck/contracts";
import type { Db, Executor } from "../../db/client";
import { NotFoundError } from "../../lib/errors";
import {
  deleteProjectViewer,
  deleteViewer,
  insertViewer,
  listViewerCandidates,
  listViewers,
  type TaskViewerRecord,
} from "./taskViewers.repository";

export type TaskViewersService = {
  list: (taskId: string) => Promise<TaskViewerRecord[]>;
  candidates: (projectId: string) => Promise<MemberUser[]>;
  grant: (executor: Executor, taskId: string, userId: string, addedBy: string) => Promise<void>;
  revoke: (executor: Executor, taskId: string, userId: string) => Promise<void>;
  remove: (taskId: string, userId: string) => Promise<void>;
  removeFromProject: (executor: Executor, projectId: string, userId: string) => Promise<void>;
};

export function createTaskViewersService({ db }: { db: Db }): TaskViewersService {
  return {
    list: (taskId) => listViewers(db, taskId),

    candidates: (projectId) => listViewerCandidates(db, projectId),

    grant: (executor, taskId, userId, addedBy) =>
      insertViewer(executor, { taskId, userId, addedBy }),

    revoke: async (executor, taskId, userId) => {
      await deleteViewer(executor, taskId, userId);
    },

    remove: async (taskId, userId) => {
      if (!(await deleteViewer(db, taskId, userId))) {
        throw new NotFoundError("This person wasn't given access to the task");
      }
    },

    removeFromProject: deleteProjectViewer,
  };
}
