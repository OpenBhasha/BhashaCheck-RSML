import { Router } from "express";
import { createEditorController } from "./editor.controller";
import type { EditorService } from "./editor.service";

export function editorRoutes({ editor }: { editor: EditorService }): Router {
  const router = Router({ mergeParams: true });
  router.get("/", createEditorController(editor).get);
  return router;
}
