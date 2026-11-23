import type {
  ProjectAccess,
  TranscriptImportRequest,
  TranscriptImportResponse,
} from "@bhashacheck/contracts";
import { type ParsedConfig, parseTranscript } from "@bhashacheck/rsml-format";
import type { Tx } from "../../db/client";
import { ConflictError, RuleViolationError } from "../../lib/errors";
import type { EditorSettings, ProjectsService } from "../projects/projects.service";
import type { SegmentsService } from "../segments/segments.service";
import type { SpeakersService } from "../speakers/speakers.service";
import type { TagSetsService } from "../tagSets/tagSets.service";
import type { TaskScope, TasksService } from "../tasks/tasks.service";
import type { PublicUser } from "../users/users.repository";
import {
  assertMayImport,
  importedRoster,
  plural,
  segmentDrafts,
  statedCodeMixLanguage,
} from "./transcriptImport.rules";

type ConfigOutcome = Pick<TranscriptImportResponse, "configApplied" | "configError">;

type ProjectTarget = { projectId: string; access: ProjectAccess; settings: EditorSettings };

export type TranscriptImportService = {
  importTranscript: (
    scope: TaskScope,
    editor: PublicUser,
    input: Required<TranscriptImportRequest>,
  ) => Promise<TranscriptImportResponse>;
};

const DIFFERENT_SETTINGS_WARNING =
  "This file's tag sets or code-mixing language differ from the project's. Only project admins can apply them, so the project's own were kept.";

export function createTranscriptImportService({
  tasks,
  projects,
  speakers,
  segments,
  tagSets,
}: {
  tasks: TasksService;
  projects: ProjectsService;
  speakers: SpeakersService;
  segments: SegmentsService;
  tagSets: TagSetsService;
}): TranscriptImportService {
  async function importConfig(
    tx: Tx,
    target: ProjectTarget,
    config: ParsedConfig,
    warnings: string[],
  ): Promise<ConfigOutcome> {
    const codeMix = statedCodeMixLanguage(config);
    if (!codeMix) {
      return {
        configApplied: false,
        configError: "The file's default code-mixing language isn't a valid language code",
      };
    }
    const apply = target.access === "manage";
    const { changed, skipped } = await tagSets.importSets(tx, target.projectId, config.tagSets, {
      apply,
    });
    const codeMixChanged =
      codeMix.stated && codeMix.language !== target.settings.defaultCodeMixLanguage;
    if (!apply) {
      if (changed || codeMixChanged) warnings.push(DIFFERENT_SETTINGS_WARNING);
      return { configApplied: false };
    }
    if (skipped.length > 0) {
      warnings.push(`Skipped from the file's tag sets: ${skipped.join("; ")}`);
    }
    if (codeMix.stated && codeMixChanged) {
      await projects.setDefaultCodeMixLanguage(tx, target.projectId, codeMix.language);
    }
    return { configApplied: true };
  }

  async function importConfigSafely(
    tx: Tx,
    target: ProjectTarget,
    config: ParsedConfig | null,
    warnings: string[],
  ): Promise<ConfigOutcome> {
    if (!config) return { configApplied: false };
    try {
      return await importConfig(tx, target, config, warnings);
    } catch (err) {
      if (err instanceof RuleViolationError) {
        return { configApplied: false, configError: err.message };
      }
      throw err;
    }
  }

  return {
    importTranscript: async (scope, editor, { text, replaceExisting }) => {
      const { cues, config } = parseTranscript(text);
      if (cues.length === 0) throw new RuleViolationError("No cues found in that file");
      const settings = await projects.editorSettings(scope.task.projectId);

      return tasks.edit(scope, editor, async (tx, locked) => {
        assertMayImport(locked, scope.access);
        if (!replaceExisting && (await segments.count(tx, locked.id)) > 0) {
          throw new ConflictError(
            "This task already has segments; confirm that the import should replace them",
          );
        }
        const warnings: string[] = [];
        await segments.removeAll(tx, locked.id, editor.id);

        const existing = await speakers.list(locked.id, tx);
        const roster = importedRoster(existing, config, cues, warnings);
        if (roster) await speakers.replaceRoster(tx, locked.id, roster);

        const speakerIds = new Set((roster ?? existing).map((speaker) => speaker.id));
        const { drafts, unknownSpeakers } = segmentDrafts(cues, speakerIds);
        if (unknownSpeakers > 0) {
          warnings.push(
            `${plural(unknownSpeakers, "segment names a speaker", "segments name a speaker")} the file doesn't list; left unassigned`,
          );
        }
        const { inserted, dropped } = await segments.insertAll(tx, locked, editor.id, drafts);
        if (dropped > 0) {
          warnings.push(
            `Skipped ${plural(dropped, "segment", "segments")} outside the audio or shorter than 20 ms`,
          );
        }

        const target = { projectId: locked.projectId, access: scope.access, settings };
        const outcome = await importConfigSafely(tx, target, config, warnings);
        return { segmentsImported: inserted, ...outcome, warnings };
      });
    },
  };
}
