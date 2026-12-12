import { type RequestHandler, Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { AuthConfig } from "../../config/env";
import { requireApproved, requireRole } from "../../http/middleware/auth";
import { RateLimitedError } from "../../lib/errors";
import { createAccountAccessController } from "./accountAccess.controller";
import type { AccountAccessService } from "./accountAccess.service";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

type Deps = { accounts: AccountAccessService; config: AuthConfig };

export function accountAccessRoutes({
  accounts,
  config,
  authenticate,
}: Deps & { authenticate: RequestHandler }): Router {
  const router = Router();
  const controller = createAccountAccessController(accounts, config);
  const admins = [authenticate, requireApproved, requireRole("super_admin", "admin")];
  router.post("/:userId/password-reset", admins, controller.createResetLink);
  router.post("/:userId/view-as", admins, controller.viewAs);
  return router;
}

export function passwordResetRoutes({ accounts, config }: Deps): Router {
  const router = Router();
  const controller = createAccountAccessController(accounts, config);
  const limiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: config.rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitedError()),
  });
  router.post("/lookup", limiter, controller.resetOwner);
  router.post("/", limiter, controller.resetPassword);
  return router;
}
