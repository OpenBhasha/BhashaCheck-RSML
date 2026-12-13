import { Router } from "express";
import { requireManage } from "../../http/middleware/scope";
import { createTaskViewersController } from "./taskViewers.controller";
import type { TaskViewersService } from "./taskViewers.service";

export function taskViewerRoutes({ taskViewers }: { taskViewers: TaskViewersService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createTaskViewersController(taskViewers);
  router.get("/viewers", requireManage, controller.list);
  router.get("/viewer-candidates", requireManage, controller.candidates);
  router.post("/viewers", requireManage, controller.add);
  router.delete("/viewers/:userId", requireManage, controller.remove);
  return router;
}
