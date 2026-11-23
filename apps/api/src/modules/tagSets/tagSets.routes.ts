import { Router } from "express";
import { requireManage } from "../../http/middleware/scope";
import { createTagSetsController } from "./tagSets.controller";
import type { TagSetsService } from "./tagSets.service";

export function tagSetRoutes({ tagSets }: { tagSets: TagSetsService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createTagSetsController(tagSets);
  router.get("/tag-sets", controller.list);
  router.post("/tag-sets/:category/entries", requireManage, controller.add);
  router.delete("/tag-sets/:category/entries/:value", requireManage, controller.remove);
  router.get("/tag-sets/:category/entries/:value/usage", requireManage, controller.usage);
  router.post("/tag-sets/:category/reset", requireManage, controller.reset);
  return router;
}
