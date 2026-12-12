import { Router } from "express";
import { trackEdit } from "../../http/middleware/editSession";
import type { EditSessionsService } from "../editSessions/editSessions.service";
import { createSpeakersController } from "./speakers.controller";
import type { SpeakersService } from "./speakers.service";

export function speakerRoutes({
  speakers,
  editSessions,
}: {
  speakers: SpeakersService;
  editSessions: EditSessionsService;
}): Router {
  const router = Router({ mergeParams: true });
  const controller = createSpeakersController(speakers);
  const track = trackEdit(editSessions);
  router.post("/speakers", track, controller.create);
  router.patch("/speakers/:speakerId", track, controller.update);
  router.delete("/speakers/:speakerId", track, controller.remove);
  router.post("/speakers/:speakerId/fill-unassigned", track, controller.fillUnassigned);
  return router;
}
