import { Router } from "express";
import { createEditorController } from "./editor.controller";
import type { EditorService } from "./editor.service";

export function editorRoutes({ editor }: { editor: EditorService }): Router {
  const router = Router({ mergeParams: true });
  const controller = createEditorController(editor);
  router.get("/", controller.get);
  router.get("/audio", controller.audio);
  router.get("/export", controller.exportTranscript);
  router.patch("/defaults", controller.setDefaults);
  return router;
}
