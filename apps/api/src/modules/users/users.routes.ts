import { type RequestHandler, Router } from "express";
import type { AuthConfig } from "../../config/env";
import { requireApproved, requireRole } from "../../http/middleware/auth";
import { createMeController, createUserAdminController } from "./users.controller";
import type { UsersService } from "./users.service";

export function meRoutes({
  users,
  authenticate,
  config,
}: {
  users: UsersService;
  authenticate: RequestHandler;
  config: AuthConfig;
}): Router {
  const router = Router();
  const controller = createMeController(users, config);
  router.use(authenticate, requireApproved);
  router.patch("/", controller.rename);
  router.patch("/password", controller.changePassword);
  return router;
}

export function userAdminRoutes({
  users,
  authenticate,
}: {
  users: UsersService;
  authenticate: RequestHandler;
}): Router {
  const router = Router();
  const controller = createUserAdminController(users);
  router.use(authenticate, requireApproved, requireRole("super_admin"));
  router.get("/", controller.list);
  router.patch("/:userId", controller.update);
  router.post("/:userId/approve", controller.approve);
  router.post("/:userId/reject", controller.reject);
  router.post("/:userId/deactivate", controller.deactivate);
  router.post("/:userId/reactivate", controller.reactivate);
  return router;
}
