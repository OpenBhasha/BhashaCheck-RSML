import type { TagDefaults, UpdateTaskDefaultsRequest } from "@bhashacheck/contracts";
import { tagDefaultsOf } from "../../lib/tagDefaults";
import type { EditorSettings, ProjectsService } from "../projects/projects.service";
import type { SegmentRow } from "../segments/segments.repository";
import type { SegmentsService } from "../segments/segments.service";
import type { SpeakerRow } from "../speakers/speakers.repository";
import type { SpeakersService } from "../speakers/speakers.service";
import type { AudioLinks, TaskScope, TasksService } from "../tasks/tasks.service";
import type { TranscriptFile, TranscriptsService } from "../transcripts/transcripts.service";
import type { PublicUser } from "../users/users.repository";

export type TaskWorkspace = TaskScope & {
  settings: EditorSettings;
  audio: AudioLinks;
  speakers: SpeakerRow[];
  segments: SegmentRow[];
  canEdit: boolean;
};

export type EditorService = {
  load: (
    scope: TaskScope,
    user: PublicUser,
    options: { readOnly: boolean },
  ) => Promise<TaskWorkspace>;
  audio: (scope: TaskScope) => Promise<AudioLinks>;
  setDefaults: (
    scope: TaskScope,
    user: PublicUser,
    patch: UpdateTaskDefaultsRequest,
  ) => Promise<TagDefaults>;
  exportTranscript: (scope: TaskScope) => Promise<TranscriptFile>;
};

export function createEditorService({
  tasks,
  projects,
  speakers,
  segments,
  transcripts,
}: {
  tasks: TasksService;
  projects: ProjectsService;
  speakers: SpeakersService;
  segments: SegmentsService;
  transcripts: TranscriptsService;
}): EditorService {
  return {
    load: async (scope, user, { readOnly }) => {
      const { task } = scope;
      const [settings, audio, speakerRows, segmentRows] = await Promise.all([
        projects.editorSettings(task.projectId),
        tasks.audioLinks(task),
        speakers.list(task.id),
        segments.list(task.id),
      ]);
      return {
        ...scope,
        settings,
        audio,
        speakers: speakerRows,
        segments: segmentRows,
        canEdit: !readOnly && tasks.canEdit(scope, user),
      };
    },

    audio: (scope) => tasks.audioLinks(scope.task),

    setDefaults: async (scope, user, patch) => {
      await tasks.edit(scope, user, (tx, locked) => tasks.setDefaults(tx, locked.id, patch));
      return tagDefaultsOf(await tasks.get(scope.task.id));
    },

    exportTranscript: async ({ task }) => {
      const [settings, speakerRows, segmentRows] = await Promise.all([
        projects.editorSettings(task.projectId),
        speakers.list(task.id),
        segments.list(task.id),
      ]);
      return transcripts.render(task, {
        settings,
        speakers: speakerRows,
        segments: segmentRows,
      });
    },
  };
}
