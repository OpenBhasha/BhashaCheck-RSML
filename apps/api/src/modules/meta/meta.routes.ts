import { Router } from "express";
import type { Db } from "../../db/client";
import { healthController, metaController } from "./meta.controller";

export function metaRoutes(db: Db): Router {
  const router = Router();
  router.get("/health", healthController(db));
  router.get("/meta", metaController);
  return router;
}
