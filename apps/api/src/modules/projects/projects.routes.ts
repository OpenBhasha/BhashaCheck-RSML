import { type RequestHandler, Router } from "express";
import { requireApproved, requireRole } from "../../http/middleware/auth";
import { loadProject, requireManage } from "../../http/middleware/scope";
import { createProjectsController } from "./projects.controller";
import type { ProjectsService } from "./projects.service";

export function projectRoutes({
  projects,
  authenticate,
  nested,
}: {
  projects: ProjectsService;
  authenticate: RequestHandler;
  nested: readonly Router[];
}): Router {
  const router = Router();
  const controller = createProjectsController(projects);
  const scoped = Router({ mergeParams: true });

  router.use(authenticate, requireApproved);
  router.get("/", controller.list);
  router.post("/", requireRole("super_admin"), controller.create);

  scoped.use(loadProject(projects));
  scoped.get("/", controller.get);
  scoped.patch("/", requireManage, controller.update);
  scoped.delete("/", requireRole("super_admin"), controller.remove);
  scoped.get("/members", requireManage, controller.members);
  scoped.get("/member-candidates", requireManage, controller.candidates);
  scoped.post("/members", requireManage, controller.addMembers);
  scoped.patch("/members/:userId", requireManage, controller.updateMember);
  scoped.delete("/members/:userId", requireManage, controller.removeMember);
  for (const child of nested) scoped.use(child);

  router.use("/:projectId", scoped);
  return router;
}
