import { Router } from "express";
import { requireManage } from "../../http/middleware/scope";
import type { TaskViewersService } from "../taskViewers/taskViewers.service";
import { createSharingController } from "./sharing.controller";
import type { SharingService } from "./sharing.service";

export function sharingRoutes({
  sharing,
  taskViewers,
}: {
  sharing: SharingService;
  taskViewers: TaskViewersService;
}): Router {
  const router = Router({ mergeParams: true });
  const controller = createSharingController(sharing, taskViewers);
  router.post("/people", requireManage, controller.addPeople);
  return router;
}
