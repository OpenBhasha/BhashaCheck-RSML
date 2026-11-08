import {
  assignTaskRequestSchema,
  createTaskRequestSchema,
  listTasksQuerySchema,
  type TaskDetailResponse,
  type TaskResponse,
  type TasksResponse,
  type TaskUploadResponse,
  taskUploadRequestSchema,
  updateTaskRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import { authUser } from "../../http/middleware/auth";
import { projectScope, taskScope } from "../../http/middleware/scope";
import { toTaskDto } from "./tasks.dto";
import type { TaskRecord } from "./tasks.repository";
import type { TasksService } from "./tasks.service";

function sendTask(res: Response, task: TaskRecord, status = 200): void {
  const body: TaskResponse = { task: toTaskDto(task) };
  res.status(status).json(body);
}

export type ProjectTasksController = Record<"list" | "uploadTarget" | "create", RequestHandler>;

export function createProjectTasksController(tasks: TasksService): ProjectTasksController {
  return {
    list: async (req, res) => {
      const scope = projectScope(req);
      const filter = listTasksQuerySchema.parse(req.query);
      const records = await tasks.list(scope.project.id, scope.access, authUser(req), filter);
      const body: TasksResponse = { tasks: records.map(toTaskDto) };
      res.json(body);
    },

    uploadTarget: async (req, res) => {
      const input = taskUploadRequestSchema.parse(req.body);
      const target = await tasks.createUploadTarget(projectScope(req).project.id, input);
      const body: TaskUploadResponse = { ...target, expiresAt: target.expiresAt.toISOString() };
      res.status(201).json(body);
    },

    create: async (req, res) => {
      const input = createTaskRequestSchema.parse(req.body);
      sendTask(res, await tasks.create(projectScope(req).project.id, authUser(req), input), 201);
    },
  };
}

export type TaskController = Record<
  "get" | "rename" | "remove" | "assign" | "start" | "submit" | "reopen",
  RequestHandler
>;

export function createTaskController(tasks: TasksService): TaskController {
  return {
    get: async (req, res) => {
      const { task, access } = taskScope(req);
      const audio = await tasks.audioUrl(task);
      const body: TaskDetailResponse = {
        task: toTaskDto(task),
        project: { id: task.projectId, name: task.projectName, access },
        audio: { url: audio.url, expiresAt: audio.expiresAt.toISOString() },
      };
      res.json(body);
    },

    rename: async (req, res) => {
      const { name } = updateTaskRequestSchema.parse(req.body);
      sendTask(res, await tasks.rename(taskScope(req).task, name));
    },

    remove: async (req, res) => {
      await tasks.remove(taskScope(req).task);
      res.status(204).end();
    },

    assign: async (req, res) => {
      const { userId } = assignTaskRequestSchema.parse(req.body);
      sendTask(res, await tasks.assign(taskScope(req).task, userId));
    },

    start: async (req, res) => {
      sendTask(res, await tasks.start(taskScope(req), authUser(req)));
    },

    submit: async (req, res) => {
      sendTask(res, await tasks.submit(taskScope(req), authUser(req)));
    },

    reopen: async (req, res) => {
      sendTask(res, await tasks.reopen(taskScope(req).task));
    },
  };
}
