import {
  type AudioAccess,
  type AudioAccessResponse,
  type TaskDefaultsResponse,
  type TaskDetailResponse,
  updateTaskDefaultsRequestSchema,
} from "@bhashacheck/contracts";
import type { RequestHandler } from "express";
import { authUser, isViewing } from "../../http/middleware/auth";
import { taskScope } from "../../http/middleware/scope";
import { projectSwitchesOf } from "../../lib/projectSwitches";
import { tagDefaultsOf } from "../../lib/tagDefaults";
import { toSegmentDto } from "../segments/segments.dto";
import { toSpeakerDto } from "../speakers/speakers.dto";
import { seesActivity, toTaskDto } from "../tasks/tasks.dto";
import type { AudioLinks } from "../tasks/tasks.service";
import type { EditorService } from "./editor.service";

export type EditorController = Record<
  "get" | "audio" | "exportTranscript" | "setDefaults",
  RequestHandler
>;

function toAudioDto({ audio, peaks }: AudioLinks): AudioAccess {
  return {
    url: audio.url,
    expiresAt: audio.expiresAt.toISOString(),
    peaksUrl: peaks?.url ?? null,
  };
}

export function createEditorController(editor: EditorService): EditorController {
  return {
    get: async (req, res) => {
      const workspace = await editor.load(taskScope(req), authUser(req), {
        readOnly: isViewing(req),
      });
      const { task } = workspace;
      const body: TaskDetailResponse = {
        task: toTaskDto(task, {
          activity: seesActivity(task, workspace.access, authUser(req).id),
        }),
        project: {
          id: task.projectId,
          name: task.projectName,
          access: workspace.access,
          defaultCodeMixLanguage: workspace.settings.defaultCodeMixLanguage,
          tagOverrides: workspace.settings.tagOverrides,
          ...tagDefaultsOf(workspace.settings),
          ...projectSwitchesOf(workspace.settings),
        },
        defaults: tagDefaultsOf(task),
        audio: toAudioDto(workspace.audio),
        speakers: workspace.speakers.map(toSpeakerDto),
        segments: workspace.segments.map(toSegmentDto),
        canEdit: workspace.canEdit,
      };
      res.json(body);
    },

    setDefaults: async (req, res) => {
      const patch = updateTaskDefaultsRequestSchema.parse(req.body);
      const body: TaskDefaultsResponse = {
        defaults: await editor.setDefaults(taskScope(req), authUser(req), patch),
      };
      res.json(body);
    },

    audio: async (req, res) => {
      const body: AudioAccessResponse = {
        audio: toAudioDto(await editor.audio(taskScope(req))),
      };
      res.json(body);
    },

    exportTranscript: async (req, res) => {
      const file = await editor.exportTranscript(taskScope(req));
      res.attachment(file.name).type("text/plain; charset=utf-8").send(file.text);
    },
  };
}
