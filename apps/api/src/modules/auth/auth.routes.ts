import { type RequestHandler, Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { AuthConfig } from "../../config/env";
import { RateLimitedError } from "../../lib/errors";
import { createAuthController } from "./auth.controller";
import type { AuthService } from "./auth.service";

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export function authRoutes({
  auth,
  authenticate,
  config,
}: {
  auth: AuthService;
  authenticate: RequestHandler;
  config: AuthConfig;
}): Router {
  const router = Router();
  const controller = createAuthController(auth, config);
  const limiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: config.rateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitedError()),
  });

  router.post("/register", limiter, controller.register);
  router.post("/login", limiter, controller.login);
  router.post("/refresh", controller.refresh);
  router.post("/logout", controller.logout);
  router.get("/me", authenticate, controller.me);
  return router;
}
