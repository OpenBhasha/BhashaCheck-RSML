import type { MemberUser } from "@bhashacheck/contracts";
import type { Db, Executor } from "../../db/client";
import { isUniqueViolation } from "../../db/errors";
import { ConflictError, NotFoundError, RuleViolationError } from "../../lib/errors";
import type { TaskRecord } from "../tasks/tasks.repository";
import type { PublicUser } from "../users/users.repository";
import {
  deleteProjectViewer,
  deleteViewer,
  findViewer,
  findViewerAccount,
  insertViewer,
  listViewerCandidates,
  listViewers,
  type TaskViewerRecord,
} from "./taskViewers.repository";

export type TaskViewersService = {
  list: (taskId: string) => Promise<TaskViewerRecord[]>;
  candidates: (task: TaskRecord) => Promise<MemberUser[]>;
  add: (task: TaskRecord, actor: PublicUser, userId: string) => Promise<TaskViewerRecord>;
  remove: (taskId: string, userId: string) => Promise<void>;
  removeFromProject: (executor: Executor, projectId: string, userId: string) => Promise<void>;
};

export function createTaskViewersService({ db }: { db: Db }): TaskViewersService {
  return {
    list: (taskId) => listViewers(db, taskId),

    candidates: (task) => listViewerCandidates(db, task),

    add: async (task, actor, userId) => {
      const account = await findViewerAccount(db, task.projectId, userId);
      if (!account) throw new NotFoundError("User not found");
      if (account.role === "super_admin" || account.projectAdmin) {
        throw new RuleViolationError("Admins of this project already see every task");
      }
      if (account.status !== "approved") {
        throw new RuleViolationError("Only approved accounts can be given access");
      }
      try {
        await insertViewer(db, { taskId: task.id, userId, addedBy: actor.id });
      } catch (err) {
        if (isUniqueViolation(err, "task_viewers_task_id_user_id_pk")) {
          throw new ConflictError("This person can already view the task");
        }
        throw err;
      }
      const viewer = await findViewer(db, task.id, userId);
      if (!viewer) throw new NotFoundError("Viewer not found");
      return viewer;
    },

    remove: async (taskId, userId) => {
      if (!(await deleteViewer(db, taskId, userId))) {
        throw new NotFoundError("This person wasn't given access to the task");
      }
    },

    removeFromProject: deleteProjectViewer,
  };
}
