import {
  addTaskViewerRequestSchema,
  taskViewerParamsSchema,
  type TaskViewer,
  type TaskViewerCandidatesResponse,
  type TaskViewerResponse,
  type TaskViewersResponse,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import type { TaskViewerRecord } from "./taskViewers.repository";
import type { TaskViewersService } from "./taskViewers.service";

export type TaskViewersController = Record<
  "list" | "candidates" | "add" | "remove",
  RequestHandler
>;

function toViewerDto({ user, addedAt }: TaskViewerRecord): TaskViewer {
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
        users: await viewers.candidates(taskScope(req).task),
      };
      res.json(body);
    },

    add: async (req, res) => {
      const { userId } = addTaskViewerRequestSchema.parse(req.body);
      const record = await viewers.add(taskScope(req).task, authUser(req), userId);
      const body: TaskViewerResponse = { viewer: toViewerDto(record) };
      res.status(201).json(body);
    },

    remove: async (req, res) => {
      const { userId } = taskViewerParamsSchema.parse(req.params);
      await viewers.remove(taskScope(req).task.id, userId);
      res.status(204).end();
    },
  };
}
