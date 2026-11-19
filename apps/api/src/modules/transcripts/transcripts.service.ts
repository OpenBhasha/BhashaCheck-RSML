import {
  BHASHACHECK_VERSION,
  RSML_VERSION,
  TASK_STAGES,
  type TaskStage,
} from "@bhashacheck/contracts";
import {
  buildRsml,
  type RsmlConfig,
  type RsmlSegment,
  type RsmlSpeaker,
  tagSetOf,
} from "@bhashacheck/rsml-format";
import type { ObjectStorage } from "../../lib/storage";
import type { EditorSettings } from "../projects/projects.service";

export type TranscriptDocument = {
  segments: readonly RsmlSegment[];
  speakers: readonly RsmlSpeaker[];
  settings: EditorSettings;
};

export type TranscriptsService = {
  keysForTask: (projectId: string, taskId: string) => string[];
  save: (
    projectId: string,
    taskId: string,
    stage: TaskStage,
    document: TranscriptDocument,
  ) => Promise<void>;
};

const RSML_CONTENT_TYPE = "text/plain; charset=utf-8";

function transcriptKey(projectId: string, taskId: string, stage: TaskStage): string {
  return `projects/${projectId}/transcripts/${taskId}/${stage}.rsml`;
}

function configOf({ speakers, settings }: TranscriptDocument): RsmlConfig {
  return {
    versions: { bhashacheck: BHASHACHECK_VERSION, rsml: RSML_VERSION },
    defaultCodeMixLanguage: settings.defaultCodeMixLanguage,
    speakers,
    tagSets: Object.fromEntries(
      Object.entries(settings.tagOverrides).map(([category, value]) => [category, tagSetOf(value)]),
    ),
  };
}

export function createTranscriptsService({
  storage,
}: {
  storage: ObjectStorage;
}): TranscriptsService {
  return {
    keysForTask: (projectId, taskId) =>
      TASK_STAGES.map((stage) => transcriptKey(projectId, taskId, stage)),

    save: (projectId, taskId, stage, document) =>
      storage.putText(
        transcriptKey(projectId, taskId, stage),
        buildRsml(document.segments, configOf(document)),
        RSML_CONTENT_TYPE,
      ),
  };
}
