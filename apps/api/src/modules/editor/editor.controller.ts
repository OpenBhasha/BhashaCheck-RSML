import type { TaskDetailResponse } from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import { toSegmentDto } from "../segments/segments.dto";
import { toSpeakerDto } from "../speakers/speakers.dto";
import { toTaskDto } from "../tasks/tasks.dto";
import type { EditorService } from "./editor.service";

export type EditorController = Record<"get", RequestHandler>;

export function createEditorController(editor: EditorService): EditorController {
  return {
    get: async (req, res) => {
      const workspace = await editor.load(taskScope(req), authUser(req));
      const { task } = workspace;
      const body: TaskDetailResponse = {
        task: toTaskDto(task),
        project: {
          id: task.projectId,
          name: task.projectName,
          access: workspace.access,
          defaultCodeMixLanguage: workspace.settings.defaultCodeMixLanguage,
          tagOverrides: workspace.settings.tagOverrides,
        },
        audio: { url: workspace.audio.url, expiresAt: workspace.audio.expiresAt.toISOString() },
        speakers: workspace.speakers.map(toSpeakerDto),
        segments: workspace.segments.map(toSegmentDto),
        canEdit: workspace.canEdit,
      };
      res.json(body);
    },
  };
}
