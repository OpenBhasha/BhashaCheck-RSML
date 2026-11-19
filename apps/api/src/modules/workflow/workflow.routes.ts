import { Router } from "express";
import { requireManage } from "../../http/middleware/scope";
import { createWorkflowController } from "./workflow.controller";
import type { WorkflowService } from "./workflow.service";

export function workflowRoutes({ workflow }: { workflow: WorkflowService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createWorkflowController(workflow);
  router.post("/assign", requireManage, controller.assign);
  router.post("/assign-reviewer", requireManage, controller.assignReviewer);
  router.post("/start", controller.start);
  router.post("/submit", controller.submit);
  router.post("/send-back", controller.sendBack);
  router.post("/reopen", requireManage, controller.reopen);
  return router;
}
