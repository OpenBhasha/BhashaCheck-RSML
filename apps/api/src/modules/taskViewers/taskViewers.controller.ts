import {
  taskViewerParamsSchema,
  type TaskViewer,
  type TaskViewerCandidatesResponse,
  type TaskViewersResponse,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { taskScope } from "../../http/middleware/scope";
import type { TaskViewerRecord } from "./taskViewers.repository";
import type { TaskViewersService } from "./taskViewers.service";

export type TaskViewersController = Record<"list" | "candidates" | "remove", RequestHandler>;

export function toViewerDto({ user, addedAt }: TaskViewerRecord): TaskViewer {
  return { user, addedAt: addedAt.toISOString() };
}

export function createTaskViewersController(viewers: TaskViewersService): TaskViewersController {
  return {
    list: async (req, res) => {
      const records = await viewers.list(taskScope(req).task.id);
      const body: TaskViewersResponse = { viewers: records.map(toViewerDto) };
      res.json(body);
    },

    candidates: async (req, res) => {
      const body: TaskViewerCandidatesResponse = {
        users: await viewers.candidates(taskScope(req).task.projectId),
      };
      res.json(body);
    },

    remove: async (req, res) => {
      const { userId } = taskViewerParamsSchema.parse(req.params);
      await viewers.remove(taskScope(req).task.id, userId);
      res.status(204).end();
    },
  };
}
