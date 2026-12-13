import {
  type CreateTaskResponse,
  createTaskRequestSchema,
  listTasksQuerySchema,
  type TaskResponse,
  type TasksResponse,
  type TaskUploadResponse,
  taskUploadRequestSchema,
  updateTaskMetadataRequestSchema,
  updateTaskRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler, Response } from "express";
import { authUser } from "../../http/middleware/auth";
import { projectScope, taskScope } from "../../http/middleware/scope";
import { seesActivity, toTaskDto } from "./tasks.dto";
import type { TaskRecord } from "./tasks.repository";
import type { TranscriptImportService } from "../transcriptImport/transcriptImport.service";
import type { TasksService } from "./tasks.service";

function sendTask(res: Response, task: TaskRecord, status = 200): void {
  const body: TaskResponse = { task: toTaskDto(task) };
  res.status(status).json(body);
}

export type ProjectTasksController = Record<"list" | "uploadTarget" | "create", RequestHandler>;

export function createProjectTasksController(
  tasks: TasksService,
  transcriptImport: TranscriptImportService,
): ProjectTasksController {
  return {
    list: async (req, res) => {
      const scope = projectScope(req);
      const filter = listTasksQuerySchema.parse(req.query);
      const user = authUser(req);
      const records = await tasks.list(scope.project.id, scope.access, user, filter);
      const body: TasksResponse = {
        tasks: records.map((record) =>
          toTaskDto(record, { activity: seesActivity(record, scope.access, user.id) }),
        ),
      };
      res.json(body);
    },

    uploadTarget: async (req, res) => {
      const input = taskUploadRequestSchema.parse(req.body);
      const target = await tasks.createUploadTarget(projectScope(req).project.id, input);
      const body: TaskUploadResponse = { ...target, expiresAt: target.expiresAt.toISOString() };
      res.status(201).json(body);
    },

    create: async (req, res) => {
      const { transcript, ...source } = createTaskRequestSchema.parse(req.body);
      const projectId = projectScope(req).project.id;
      if (!transcript) {
        sendTask(res, await tasks.create(projectId, authUser(req), source), 201);
        return;
      }
      const created = await transcriptImport.createTask(projectId, authUser(req), {
        ...source,
        transcript,
      });
      const body: CreateTaskResponse = {
        task: toTaskDto(created.task),
        transcript: created.transcript,
      };
      res.status(201).json(body);
    },
  };
}

export type TaskController = Record<"rename" | "updateMetadata" | "remove", RequestHandler>;

export function createTaskController(tasks: TasksService): TaskController {
  return {
    rename: async (req, res) => {
      const { name } = updateTaskRequestSchema.parse(req.body);
      sendTask(res, await tasks.rename(taskScope(req).task, name));
    },

    updateMetadata: async (req, res) => {
      const { metadata } = updateTaskMetadataRequestSchema.parse(req.body);
      sendTask(res, await tasks.updateMetadata(taskScope(req), authUser(req), metadata));
    },

    remove: async (req, res) => {
      await tasks.remove(taskScope(req).task);
      res.status(204).end();
    },
  };
}
