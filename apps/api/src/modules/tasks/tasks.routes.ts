import { MAX_TRANSCRIPT_FILE_BYTES } from "@bhashacheck/contracts";
import express, { type RequestHandler, Router } from "express";
import { requireApproved } from "../../http/middleware/auth";
import { trackEdit } from "../../http/middleware/editSession";
import { loadTask, requireManage } from "../../http/middleware/scope";
import { createProjectTasksController, createTaskController } from "./tasks.controller";
import type { TranscriptImportService } from "../transcriptImport/transcriptImport.service";
import type { EditSessionsService } from "../editSessions/editSessions.service";
import type { TasksService } from "./tasks.service";

export const PROJECT_TASKS_PATH = "/tasks";

export const createTaskBody = express.json({ limit: MAX_TRANSCRIPT_FILE_BYTES * 2 });

export function projectTaskRoutes({
  tasks,
  transcriptImport,
}: {
  tasks: TasksService;
  transcriptImport: TranscriptImportService;
}): Router {
  const router = Router({ mergeParams: true });
  const controller = createProjectTasksController(tasks, transcriptImport);
  router.get("/tasks", controller.list);
  router.post("/task-uploads", requireManage, controller.uploadTarget);
  router.post(PROJECT_TASKS_PATH, requireManage, controller.create);
  return router;
}

export function taskRoutes({
  tasks,
  authenticate,
  nested,
  editSessions,
}: {
  tasks: TasksService;
  authenticate: RequestHandler;
  nested: readonly Router[];
  editSessions: EditSessionsService;
}): Router {
  const router = Router();
  const controller = createTaskController(tasks);
  const scoped = Router({ mergeParams: true });

  router.use(authenticate, requireApproved);
  scoped.use(loadTask(tasks));
  scoped.patch("/", requireManage, controller.rename);
  scoped.delete("/", requireManage, controller.remove);
  scoped.put("/metadata", trackEdit(editSessions), controller.updateMetadata);
  for (const child of nested) scoped.use(child);
  router.use("/:taskId", scoped);
  return router;
}
