import { Router } from "express";
import { createSpeakersController } from "./speakers.controller";
import type { SpeakersService } from "./speakers.service";

export function speakerRoutes({ speakers }: { speakers: SpeakersService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createSpeakersController(speakers);
  router.post("/speakers", controller.create);
  router.patch("/speakers/:speakerId", controller.update);
  router.delete("/speakers/:speakerId", controller.remove);
  router.post("/speakers/:speakerId/fill-unassigned", controller.fillUnassigned);
  return router;
}
