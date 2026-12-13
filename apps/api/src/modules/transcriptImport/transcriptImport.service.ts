import type {
  CreateTaskRequest,
  ImportSummary,
  TranscriptFile,
  TranscriptImportRequest,
  TranscriptImportResponse,
} from "@bhashacheck/contracts";
import {
  type ParsedConfig,
  type ParsedTranscript,
  parseTranscript,
} from "@bhashacheck/rsml-format";
import type { Db, Tx } from "../../db/client";
import { ConflictError, RuleViolationError } from "../../lib/errors";
import type { Logger } from "../../lib/logger";
import type { EditorSettings, ProjectsService } from "../projects/projects.service";
import type { SegmentsService } from "../segments/segments.service";
import type { SpeakersService } from "../speakers/speakers.service";
import type { TagSetsService } from "../tagSets/tagSets.service";
import type { LockedTask, TaskRecord } from "../tasks/tasks.repository";
import type { TaskScope, TasksService } from "../tasks/tasks.service";
import {
  type CommitAuthor,
  commitAuthor,
  creditsFor,
  type TranscriptsService,
  type VersionStats,
} from "../transcripts/transcripts.service";
import type { PublicUser } from "../users/users.repository";
import {
  assertMayImport,
  draftTextOf,
  importedRoster,
  plural,
  restoredMetadata,
  segmentDrafts,
  statedCodeMixLanguage,
  statedTagDefaults,
  statedMetadata,
} from "./transcriptImport.rules";

type ConfigOutcome = Pick<TranscriptImportResponse, "configApplied" | "configError">;

type SettingsPolicy = { apply: boolean; keptWarning: string };

type ImportOutcome = TranscriptImportResponse & { stats: VersionStats };

export type CreatedTask = { task: TaskRecord; transcript: ImportSummary };

export type TranscriptImportService = {
  importTranscript: (
    scope: TaskScope,
    editor: PublicUser,
    input: TranscriptImportRequest & { replaceExisting: boolean },
  ) => Promise<TranscriptImportResponse>;
  createTask: (
    projectId: string,
    actor: PublicUser,
    input: CreateTaskRequest & { transcript: TranscriptFile },
  ) => Promise<CreatedTask>;
  restoreFromImports: () => Promise<{ restored: number; failed: number }>;
};

const KEPT_FOR_NON_ADMINS =
  "This file's tag sets or code-mixing language differ from the project's. Only project admins can apply them, so the project's own were kept.";

const KEPT_FOR_BULK =
  "This file's tag sets or code-mixing language differ from the project's. Uploads never change project settings, so the project's own were kept.";

const UNNAMED_FILE = "a file";

function parseOrReject(text: string): ParsedTranscript {
  const parsed = parseTranscript(text);
  if (parsed.cues.length === 0) throw new RuleViolationError("No cues found in that file");
  return parsed;
}

export function createTranscriptImportService({
  db,
  tasks,
  projects,
  speakers,
  segments,
  tagSets,
  transcripts,
  logger,
}: {
  db: Db;
  tasks: TasksService;
  projects: ProjectsService;
  speakers: SpeakersService;
  segments: SegmentsService;
  tagSets: TagSetsService;
  transcripts: TranscriptsService;
  logger: Logger;
}): TranscriptImportService {
  async function importConfig(
    tx: Tx,
    projectId: string,
    settings: EditorSettings,
    config: ParsedConfig,
    policy: SettingsPolicy,
    warnings: string[],
  ): Promise<ConfigOutcome> {
    const codeMix = statedCodeMixLanguage(config);
    if (!codeMix) {
      return {
        configApplied: false,
        configError: "The file's default code-mixing language isn't a valid language code",
      };
    }
    const { changed, skipped } = await tagSets.importSets(tx, projectId, config.tagSets, {
      apply: policy.apply,
    });
    const codeMixChanged = codeMix.stated && codeMix.language !== settings.defaultCodeMixLanguage;
    if (!policy.apply) {
      if (changed || codeMixChanged) warnings.push(policy.keptWarning);
      return { configApplied: false };
    }
    if (skipped.length > 0) {
      warnings.push(`Skipped from the file's tag sets: ${skipped.join("; ")}`);
    }
    if (codeMix.stated && codeMixChanged) {
      await projects.setDefaultCodeMixLanguage(tx, projectId, codeMix.language);
    }
    return { configApplied: true };
  }

  async function importConfigSafely(
    tx: Tx,
    projectId: string,
    settings: EditorSettings,
    config: ParsedConfig | null,
    policy: SettingsPolicy,
    warnings: string[],
  ): Promise<ConfigOutcome> {
    if (!config) return { configApplied: false };
    try {
      return await importConfig(tx, projectId, settings, config, policy, warnings);
    } catch (err) {
      if (err instanceof RuleViolationError) {
        return { configApplied: false, configError: err.message };
      }
      throw err;
    }
  }

  async function importInto(
    tx: Tx,
    task: Pick<LockedTask, "id" | "projectId" | "audioDurationMs">,
    editorId: string,
    { cues, config }: ParsedTranscript,
    settings: EditorSettings,
    policy: SettingsPolicy,
  ): Promise<ImportOutcome> {
    const warnings: string[] = [];
    const existing = await speakers.list(task.id, tx);
    const roster = importedRoster(existing, config, cues, warnings);
    if (roster) await speakers.replaceRoster(tx, task.id, roster);

    const speakerIds = new Set((roster ?? existing).map((speaker) => speaker.id));
    const { drafts, unknownSpeakers } = segmentDrafts(cues, speakerIds);
    const draftText = draftTextOf(cues);
    if (draftText !== null) await tasks.setDraftText(tx, task.id, draftText);
    if (unknownSpeakers > 0) {
      warnings.push(
        `${plural(unknownSpeakers, "segment names a speaker", "segments name a speaker")} the file doesn't list; left unassigned`,
      );
    }
    const { inserted, dropped } = await segments.insertAll(tx, task, editorId, drafts);
    if (dropped > 0) {
      warnings.push(
        `Skipped ${plural(dropped, "segment", "segments")} outside the audio or shorter than 20 ms`,
      );
    }
    const outcome = await importConfigSafely(
      tx,
      task.projectId,
      settings,
      config,
      policy,
      warnings,
    );
    if (config) {
      const defaults = statedTagDefaults(config, settings, warnings);
      if (Object.keys(defaults).length > 0) await tasks.setDefaults(tx, task.id, defaults);
    }
    const imported = await segments.list(task.id, tx);
    return {
      segmentsImported: inserted,
      ...outcome,
      warnings,
      stats: {
        segments: imported.length,
        verified: imported.filter((segment) => segment.verified).length,
        flagged: imported.filter((segment) => segment.flagged).length,
        speakers: (roster ?? existing).length,
      },
    };
  }

  async function withStoredFile<T>(
    projectId: string,
    taskId: string,
    text: string,
    work: (storageKey: string) => Promise<T>,
  ): Promise<T> {
    const storageKey = await transcripts.storeImport(projectId, taskId, text);
    try {
      return await work(storageKey);
    } catch (err) {
      await transcripts.discardImport(storageKey).catch(() => undefined);
      throw err;
    }
  }

  function recordOf(
    taskId: string,
    stage: LockedTask["stage"],
    author: CommitAuthor,
    credits: ReturnType<typeof creditsFor>,
    file: { fileName: string; text: string; storageKey: string },
    stats: VersionStats,
  ) {
    return { taskId, stage, author, credits, ...file, stats };
  }

  async function restoreTask(taskId: string): Promise<void> {
    const task = await tasks.get(taskId);
    const text = await transcripts.latestImportText(taskId).catch(async (err: unknown) => {
      await db.transaction(async (tx) => {
        await tasks.lock(tx, taskId);
        await segments.compareWithDraft(tx, taskId);
      });
      throw err;
    });
    const { cues, config } = text === null ? { cues: [], config: null } : parseTranscript(text);
    const speakerIds = new Set(cues.flatMap((cue) => cue.meta?.speakerId ?? []));
    const { drafts } = segmentDrafts(cues, speakerIds);
    const metadata = restoredMetadata(task.metadata, statedMetadata(config));
    await db.transaction(async (tx) => {
      const locked = await tasks.lock(tx, taskId);
      if ((await tasks.draftText(tx, taskId)) === null) {
        await tasks.setDraftText(tx, taskId, draftTextOf(cues) ?? "");
      }
      await segments.compareWithDraft(tx, taskId);
      await segments.restoreAttributes(tx, locked, drafts);
      if (metadata) await tasks.restoreMetadata(tx, taskId, metadata);
    });
  }

  return {
    restoreFromImports: async () => {
      const outcome = { restored: 0, failed: 0 };
      const pending = [...(await segments.taskIdsToRestore()), ...(await tasks.idsWithoutDraft())];
      for (const taskId of new Set(pending)) {
        try {
          await restoreTask(taskId);
          outcome.restored += 1;
        } catch (err) {
          logger.warn({ err, taskId }, "could not restore values from the imported file");
          outcome.failed += 1;
        }
      }
      return outcome;
    },

    importTranscript: async (scope, editor, { text, fileName, replaceExisting }) => {
      const parsed = parseOrReject(text);
      const settings = await projects.editorSettings(scope.task.projectId);
      const name = fileName ?? UNNAMED_FILE;

      return withStoredFile(scope.task.projectId, scope.task.id, text, (storageKey) =>
        tasks.edit(scope, editor, async (tx, locked) => {
          assertMayImport(locked, scope.access);
          if (!replaceExisting && (await segments.count(tx, locked.id)) > 0) {
            throw new ConflictError(
              "This task already has segments; confirm that the import should replace them",
            );
          }
          await segments.removeAll(tx, locked.id, editor.id);
          const metadata = statedMetadata(parsed.config);
          if (metadata && scope.access === "manage") {
            await tasks.setMetadata(tx, locked.id, metadata);
          }
          const policy = { apply: scope.access === "manage", keptWarning: KEPT_FOR_NON_ADMINS };
          const { stats, ...response } = await importInto(
            tx,
            locked,
            editor.id,
            parsed,
            settings,
            policy,
          );
          await transcripts.recordImport(
            tx,
            recordOf(
              locked.id,
              locked.stage,
              commitAuthor(locked, editor),
              creditsFor(scope.task, locked.stage),
              { fileName: name, text, storageKey },
              stats,
            ),
          );
          return response;
        }),
      );
    },

    createTask: async (projectId, actor, { transcript, ...source }) => {
      const parsed = parseOrReject(transcript.text);
      const settings = await projects.editorSettings(projectId);
      const prepared = await tasks.prepare(projectId, actor, source);

      const summary = await withStoredFile(projectId, prepared.id, transcript.text, (storageKey) =>
        db.transaction(async (tx) => {
          const metadata = statedMetadata(parsed.config) ?? {};
          const task = await tasks.insert(tx, { ...prepared, metadata });
          const policy = { apply: false, keptWarning: KEPT_FOR_BULK };
          const outcome = await importInto(tx, task, actor.id, parsed, settings, policy);
          await transcripts.recordImport(
            tx,
            recordOf(
              task.id,
              task.stage,
              commitAuthor(task, actor),
              { annotator: null },
              { fileName: transcript.fileName, text: transcript.text, storageKey },
              outcome.stats,
            ),
          );
          return { segmentsImported: outcome.segmentsImported, warnings: outcome.warnings };
        }),
      );
      return { task: await tasks.get(prepared.id), transcript: summary };
    },
  };
}
