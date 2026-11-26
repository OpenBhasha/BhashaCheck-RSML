import { BHASHACHECK_VERSION, TASK_STAGES, type TaskStage } from "@bhashacheck/contracts";
import {
  buildRsml,
  type RsmlAnnotation,
  type RsmlConfig,
  type RsmlSegment,
  type RsmlSpeaker,
} from "@bhashacheck/rsml-format";
import { VERSION as RSML_VERSION } from "rsml/core";
import type { ObjectStorage } from "../../lib/storage";
import type { EditorSettings } from "../projects/projects.service";
import type { TagSetsService } from "../tagSets/tagSets.service";

export type TranscriptDocument = {
  segments: readonly RsmlSegment[];
  speakers: readonly RsmlSpeaker[];
  settings: EditorSettings;
  annotation: RsmlAnnotation;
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

export function createTranscriptsService({
  storage,
  tagSets,
}: {
  storage: ObjectStorage;
  tagSets: TagSetsService;
}): TranscriptsService {
  function configOf({ speakers, settings, annotation }: TranscriptDocument): RsmlConfig {
    return {
      versions: { bhashacheck: BHASHACHECK_VERSION, rsml: RSML_VERSION },
      defaultCodeMixLanguage: settings.defaultCodeMixLanguage,
      speakers,
      tagSets: tagSets.forTranscript(settings.tagOverrides),
      annotation,
    };
  }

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
