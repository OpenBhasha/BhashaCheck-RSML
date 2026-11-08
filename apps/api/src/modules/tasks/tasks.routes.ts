import { type RequestHandler, Router } from "express";
import { requireApproved } from "../../http/middleware/auth";
import { loadTask, requireManage } from "../../http/middleware/scope";
import { createProjectTasksController, createTaskController } from "./tasks.controller";
import type { TasksService } from "./tasks.service";

export function projectTaskRoutes({ tasks }: { tasks: TasksService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createProjectTasksController(tasks);
  router.get("/tasks", controller.list);
  router.post("/task-uploads", requireManage, controller.uploadTarget);
  router.post("/tasks", requireManage, controller.create);
  return router;
}

export function taskRoutes({
  tasks,
  authenticate,
}: {
  tasks: TasksService;
  authenticate: RequestHandler;
}): Router {
  const router = Router();
  const controller = createTaskController(tasks);
  const scoped = Router({ mergeParams: true });

  router.use(authenticate, requireApproved);
  scoped.use(loadTask(tasks));
  scoped.get("/", controller.get);
  scoped.patch("/", requireManage, controller.rename);
  scoped.delete("/", requireManage, controller.remove);
  scoped.post("/assign", requireManage, controller.assign);
  scoped.post("/start", controller.start);
  scoped.post("/submit", controller.submit);
  scoped.post("/reopen", requireManage, controller.reopen);
  router.use("/:taskId", scoped);
  return router;
}
