import { effectiveTagDefaults } from "../../lib/tagDefaults";
import { createHash, randomUUID } from "node:crypto";
import {
  BHASHACHECK_VERSION,
  RSML_VERSION,
  MAX_VERSION_MESSAGE_CHARS,
  TASK_STAGES,
  type TaskStage,
  type TranscriptVersion,
  type VersionAuthorRole,
  type VersionEvent,
} from "@bhashacheck/contracts";
import {
  buildRsml,
  parseTranscript,
  type RsmlAnnotation,
  type RsmlConfig,
  type RsmlPerson,
  type RsmlSegment,
  type RsmlSpeaker,
} from "@bhashacheck/rsml-format";
import type { Db, Tx } from "../../db/client";
import { NotFoundError } from "../../lib/errors";
import { isStageWorker, type TaskWorkers } from "../access/access.service";
import type { ObjectStorage, SignedUrl } from "../../lib/storage";
import type { EditorSettings } from "../projects/projects.service";
import type { TagSetsService } from "../tagSets/tagSets.service";
import type { TaskRecord } from "../tasks/tasks.repository";
import { toVersionDto } from "./transcripts.dto";
import {
  deleteVersion,
  findLatestImportKey,
  findLatestVersion,
  findVersion,
  insertVersion,
  listVersions,
  type NewVersion,
} from "./transcripts.repository";

export type TranscriptDocument = {
  segments: readonly RsmlSegment[];
  speakers: readonly RsmlSpeaker[];
  settings: EditorSettings;
};

export type CommitAuthor = RsmlPerson & { role: VersionAuthorRole };

export type CommitDraft = {
  task: TaskRecord;
  stage: TaskStage;
  event: VersionEvent;
  author: CommitAuthor;
  message: string;
  document: TranscriptDocument;
  at?: Date;
};

export type PreparedCommit = { id: string; key: string; text: string };

export type VersionStats = {
  segments: number;
  verified: number;
  flagged: number;
  speakers: number;
};

export type ImportRecord = {
  taskId: string;
  stage: TaskStage;
  author: CommitAuthor;
  credits: RsmlAnnotation;
  fileName: string;
  storageKey: string;
  text: string;
  stats: VersionStats;
};

export type VersionDownload = { version: TranscriptVersion; download: SignedUrl };

export type TranscriptFile = { name: string; text: string };

export type TranscriptsService = {
  render: (task: TaskRecord, document: TranscriptDocument) => TranscriptFile;
  prepare: (tx: Tx, draft: CommitDraft) => Promise<PreparedCommit>;
  publish: (commit: PreparedCommit) => Promise<void>;
  abandon: (commit: PreparedCommit) => Promise<void>;
  list: (taskId: string) => Promise<TranscriptVersion[]>;
  download: (task: TaskRecord, number: number) => Promise<VersionDownload>;
  removeForTask: (projectId: string, taskId: string) => Promise<void>;
  removeForProject: (projectId: string) => Promise<void>;
  registerLegacyFiles: (task: TaskRecord) => Promise<number>;
  storeImport: (projectId: string, taskId: string, text: string) => Promise<string>;
  recordImport: (tx: Tx, record: ImportRecord) => Promise<void>;
  discardImport: (storageKey: string) => Promise<void>;
  latestImportText: (taskId: string) => Promise<string | null>;
};

const RSML_CONTENT_TYPE = "text/plain; charset=utf-8";
const LEGACY_MESSAGE = "Registered from the file saved before version history existed";

function projectPrefix(projectId: string): string {
  return `projects/${projectId}/transcripts/`;
}

function taskPrefix(projectId: string, taskId: string): string {
  return `${projectPrefix(projectId)}${taskId}/`;
}

function versionKey(projectId: string, taskId: string, number: number): string {
  return `${taskPrefix(projectId, taskId)}v${String(number).padStart(4, "0")}.rsml`;
}

function legacyKey(projectId: string, taskId: string, stage: TaskStage): string {
  return `${taskPrefix(projectId, taskId)}${stage}.rsml`;
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function fileStem(taskName: string): string {
  return taskName.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80) || "transcript";
}

function downloadName(taskName: string, number: number): string {
  return `${fileStem(taskName)}-v${String(number).padStart(4, "0")}.rsml`;
}

function person(id: string | null, name: string | null): RsmlPerson | null {
  return id === null ? null : { id, name: name ?? "" };
}

export function commitAuthor(
  task: TaskWorkers & { stage: TaskStage },
  user: RsmlPerson,
): CommitAuthor {
  if (!isStageWorker(task, user.id)) return { id: user.id, name: user.name, role: "admin" };
  return { ...user, role: task.stage === "transcription" ? "annotator" : "reviewer" };
}

export function creditsFor(task: TaskRecord, stage: TaskStage): RsmlAnnotation {
  const annotator = person(task.assigneeId, task.assigneeName);
  if (stage === "transcription") return { annotator };
  return { annotator, reviewer: person(task.reviewerId, task.reviewerName) };
}

function stageWorker(task: TaskRecord, stage: TaskStage): CommitAuthor | null {
  const worker =
    stage === "transcription"
      ? person(task.assigneeId, task.assigneeName)
      : person(task.reviewerId, task.reviewerName);
  if (!worker) return null;
  return { ...worker, role: stage === "transcription" ? "annotator" : "reviewer" };
}

export function createTranscriptsService({
  db,
  storage,
  tagSets,
}: {
  db: Db;
  storage: ObjectStorage;
  tagSets: TagSetsService;
}): TranscriptsService {
  function configOf(
    task: TaskRecord,
    stage: TaskStage,
    { speakers, settings }: TranscriptDocument,
  ): RsmlConfig {
    return {
      versions: { bhashacheck: BHASHACHECK_VERSION, rsml: RSML_VERSION },
      defaultCodeMixLanguage: settings.defaultCodeMixLanguage,
      ...effectiveTagDefaults(task, settings),
      speakers,
      tagSets: tagSets.forTranscript(settings.tagOverrides),
      annotation: creditsFor(task, stage),
      metadata: task.metadata,
    };
  }

  function versionedConfig(
    draft: CommitDraft,
    number: number,
    parent: string | null,
    at: Date,
  ): RsmlConfig {
    return {
      ...configOf(draft.task, draft.stage, draft.document),
      version: {
        number,
        event: draft.event,
        stage: draft.stage,
        createdAt: at.toISOString(),
        author: draft.author,
        message: draft.message,
        parentSha256: parent,
      },
    };
  }

  async function readText(key: string): Promise<string> {
    return new Response(await storage.openStream(key)).text();
  }

  return {
    render: (task, document) => ({
      name: `${fileStem(task.name)}.rsml`,
      text: buildRsml(document.segments, configOf(task, task.stage, document)),
    }),

    prepare: async (tx, draft) => {
      const { task, document } = draft;
      const latest = await findLatestVersion(tx, task.id);
      const number = (latest?.number ?? 0) + 1;
      const parentSha256 = latest?.sha256 ?? null;
      const createdAt = draft.at ?? new Date();
      const text = buildRsml(
        document.segments,
        versionedConfig(draft, number, parentSha256, createdAt),
      );
      const credits = creditsFor(task, draft.stage);
      const key = versionKey(task.projectId, task.id, number);
      const row = await insertVersion(tx, {
        taskId: task.id,
        number,
        stage: draft.stage,
        event: draft.event,
        authorId: draft.author.id,
        authorName: draft.author.name,
        authorRole: draft.author.role,
        annotatorId: credits.annotator?.id ?? null,
        annotatorName: credits.annotator?.name ?? null,
        reviewerId: credits.reviewer?.id ?? null,
        reviewerName: credits.reviewer?.name ?? null,
        message: draft.message,
        storageKey: key,
        sha256: sha256(text),
        parentSha256,
        sizeBytes: Buffer.byteLength(text, "utf8"),
        segmentCount: document.segments.length,
        verifiedCount: document.segments.filter((segment) => segment.verified).length,
        flaggedCount: document.segments.filter((segment) => segment.flagged).length,
        speakerCount: document.speakers.length,
        createdAt,
      });
      return { id: row.id, key, text };
    },

    publish: (commit) => storage.putText(commit.key, commit.text, RSML_CONTENT_TYPE),

    abandon: async (commit) => {
      await deleteVersion(db, commit.id);
      await storage.remove([commit.key]).catch(() => undefined);
    },

    list: async (taskId) => (await listVersions(db, taskId)).map(toVersionDto),

    download: async (task, number) => {
      const row = await findVersion(db, task.id, number);
      if (!row) throw new NotFoundError("Version not found");
      return {
        version: toVersionDto(row),
        download: await storage.presignDownload(row.storageKey, downloadName(task.name, number)),
      };
    },

    storeImport: async (projectId, taskId, text) => {
      const key = `${taskPrefix(projectId, taskId)}imports/${randomUUID()}.rsml`;
      await storage.putText(key, text, RSML_CONTENT_TYPE);
      return key;
    },

    recordImport: async (tx, record) => {
      const latest = await findLatestVersion(tx, record.taskId);
      const { annotator, reviewer } = record.credits;
      await insertVersion(tx, {
        taskId: record.taskId,
        number: (latest?.number ?? 0) + 1,
        stage: record.stage,
        event: "imported",
        authorId: record.author.id,
        authorName: record.author.name,
        authorRole: record.author.role,
        annotatorId: annotator?.id ?? null,
        annotatorName: annotator?.name ?? null,
        reviewerId: reviewer?.id ?? null,
        reviewerName: reviewer?.name ?? null,
        message: `Imported from ${record.fileName}`.slice(0, MAX_VERSION_MESSAGE_CHARS),
        storageKey: record.storageKey,
        sha256: sha256(record.text),
        parentSha256: latest?.sha256 ?? null,
        sizeBytes: Buffer.byteLength(record.text, "utf8"),
        segmentCount: record.stats.segments,
        verifiedCount: record.stats.verified,
        flaggedCount: record.stats.flagged,
        speakerCount: record.stats.speakers,
      });
    },

    discardImport: (storageKey) => storage.remove([storageKey]),

    latestImportText: async (taskId) => {
      const key = await findLatestImportKey(db, taskId);
      return key ? readText(key) : null;
    },

    removeForTask: (projectId, taskId) => storage.removePrefix(taskPrefix(projectId, taskId)),

    removeForProject: (projectId) => storage.removePrefix(projectPrefix(projectId)),

    registerLegacyFiles: async (task) => {
      if (await findLatestVersion(db, task.id)) return 0;
      let parentSha256: string | null = null;
      let number = 0;
      for (const stage of TASK_STAGES) {
        const legacy = legacyKey(task.projectId, task.id, stage);
        const stored = await storage.stat(legacy);
        if (!stored) continue;
        const text = await readText(legacy);
        const { cues, config } = parseTranscript(text);
        number += 1;
        const key = versionKey(task.projectId, task.id, number);
        const credits = creditsFor(task, stage);
        const author = stageWorker(task, stage) ?? { id: task.createdBy, name: "", role: "admin" };
        const row: NewVersion = {
          taskId: task.id,
          number,
          stage,
          event: stage === "transcription" ? "submitted" : "approved",
          authorId: author.id,
          authorName: author.name,
          authorRole: author.role,
          annotatorId: credits.annotator?.id ?? null,
          annotatorName: credits.annotator?.name ?? null,
          reviewerId: credits.reviewer?.id ?? null,
          reviewerName: credits.reviewer?.name ?? null,
          message: LEGACY_MESSAGE,
          storageKey: key,
          sha256: sha256(text),
          parentSha256,
          sizeBytes: Buffer.byteLength(text, "utf8"),
          segmentCount: cues.length,
          verifiedCount: cues.filter((cue) => cue.meta?.verified).length,
          flaggedCount: cues.filter((cue) => cue.meta?.flagged).length,
          speakerCount: config?.speakers?.length ?? 0,
          createdAt: stored.lastModified ?? new Date(),
        };
        await storage.putText(key, text, RSML_CONTENT_TYPE);
        await insertVersion(db, row);
        parentSha256 = row.sha256;
      }
      return number;
    },
  };
}
