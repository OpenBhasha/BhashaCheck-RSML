import { randomUUID } from "node:crypto";
import path from "node:path";
import type {
  CreateTaskRequest,
  ListTasksQuery,
  ProjectAccess,
  TaskUploadRequest,
} from "@bhashacheck/contracts";
import type { StorageConfig } from "../../config/env";
import type { Db, Executor, Tx } from "../../db/client";
import { isUniqueViolation } from "../../db/errors";
import { probeAudio } from "../../lib/audioProbe";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  RuleViolationError,
  UnsupportedMediaError,
} from "../../lib/errors";
import type { Logger } from "../../lib/logger";
import type { ObjectStorage, SignedUrl } from "../../lib/storage";
import { type AccessService, canWorkOn, isStageWorker } from "../access/access.service";
import type { MemberRecord } from "../projects/projects.repository";
import type { TranscriptsService } from "../transcripts/transcripts.service";
import type { PublicUser } from "../users/users.repository";
import type { WaveformsService } from "../waveforms/waveforms.service";
import {
  deleteTask,
  findTaskRecord,
  insertTask,
  type LockedTask,
  listTaskFiles,
  listAllTaskRecords,
  listTaskRecords,
  listTasksWithoutPeaks,
  lockTask,
  raiseNextSpeakerId,
  releaseAnnotator,
  releaseReviewer,
  setPeaksKey,
  storageKeyInUse,
  type TaskFiles,
  takeNextSpeakerId,
  type TaskFilter,
  type TaskGuard,
  type TaskPatch,
  type TaskRecord,
  updateTask,
} from "./tasks.repository";

export type TaskScope = { task: TaskRecord; access: ProjectAccess };

export type TaskEdit<T> = (tx: Tx, task: LockedTask) => Promise<T>;

export type AudioLinks = { audio: SignedUrl; peaks: SignedUrl | null };

export type PeaksBackfill = { generated: number; failed: number };

export type UploadTarget = {
  uploadUrl: string;
  storageKey: string;
  headers: Record<string, string>;
  expiresAt: Date;
};

export type TasksService = {
  findAccessible: (taskId: string, user: PublicUser) => Promise<TaskScope | null>;
  get: (taskId: string) => Promise<TaskRecord>;
  listAll: () => Promise<TaskRecord[]>;
  list: (
    projectId: string,
    access: ProjectAccess,
    user: PublicUser,
    filter: ListTasksQuery,
  ) => Promise<TaskRecord[]>;
  createUploadTarget: (projectId: string, input: TaskUploadRequest) => Promise<UploadTarget>;
  create: (projectId: string, actor: PublicUser, input: CreateTaskRequest) => Promise<TaskRecord>;
  audioLinks: (task: TaskRecord) => Promise<AudioLinks>;
  generateMissingPeaks: () => Promise<PeaksBackfill>;
  rename: (task: TaskRecord, name: string) => Promise<TaskRecord>;
  remove: (task: TaskRecord) => Promise<void>;
  canEdit: (scope: TaskScope, user: PublicUser) => boolean;
  edit: <T>(scope: TaskScope, editor: PublicUser, work: TaskEdit<T>) => Promise<T>;
  lock: (tx: Tx, taskId: string) => Promise<LockedTask>;
  transition: (
    executor: Executor,
    taskId: string,
    patch: TaskPatch,
    guard: TaskGuard,
  ) => Promise<boolean>;
  allocateSpeakerId: (tx: Tx, taskId: string) => Promise<number>;
  reserveSpeakerIds: (tx: Tx, taskId: string, highestUsed: number) => Promise<void>;
  releaseMember: (projectId: string, member: MemberRecord, executor: Executor) => Promise<number>;
  storageKeysForProject: (projectId: string) => Promise<string[]>;
};

function audioPrefix(projectId: string): string {
  return `projects/${projectId}/audio/`;
}

function safeExtension(fileName: string): string {
  const extension = path.extname(fileName).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(extension) ? extension : "";
}

function nameFromFile(originalName: string): string {
  const base = path.parse(originalName).name.trim() || originalName.trim();
  return base.slice(0, 200);
}

function storedKeys(files: TaskFiles): string[] {
  return files.audioPeaksKey
    ? [files.audioStorageKey, files.audioPeaksKey]
    : [files.audioStorageKey];
}

function visibleTo(access: ProjectAccess, user: PublicUser, filter: ListTasksQuery): TaskFilter {
  if (access === "annotate") return { ...filter, assigneeId: user.id };
  if (access === "review") return { ...filter, assigneeId: undefined, reviewerId: user.id };
  return filter;
}

export function createTasksService({
  db,
  storage,
  storageConfig,
  access,
  transcripts,
  waveforms,
  logger,
}: {
  db: Db;
  storage: ObjectStorage;
  storageConfig: StorageConfig;
  access: AccessService;
  transcripts: TranscriptsService;
  waveforms: WaveformsService;
  logger: Logger;
}): TasksService {
  async function get(taskId: string): Promise<TaskRecord> {
    const record = await findTaskRecord(db, taskId);
    if (!record) throw new NotFoundError("Task not found");
    return record;
  }

  async function lock(tx: Tx, taskId: string): Promise<LockedTask> {
    const task = await lockTask(tx, taskId);
    if (!task) throw new NotFoundError("Task not found");
    return task;
  }

  async function discard(keys: string[]): Promise<void> {
    await storage.remove(keys).catch((err: unknown) => {
      logger.error({ err, count: keys.length }, "failed to delete task files");
    });
  }

  function assertEditable(task: LockedTask, scope: TaskScope, editor: PublicUser): void {
    if (task.status === "completed") {
      throw new ConflictError("This task is completed; reopen it to make changes");
    }
    if (!canWorkOn(task, scope.access, editor.id)) {
      throw new ForbiddenError(
        task.stage === "transcription"
          ? "This task is with its annotator; only they and project admins can edit it"
          : "This task is in verification; only its reviewer and project admins can edit it",
      );
    }
  }

  return {
    findAccessible: async (taskId, user) => {
      const task = await findTaskRecord(db, taskId);
      if (!task) return null;
      const level = await access.taskAccess(task, user);
      return level ? { task, access: level } : null;
    },

    get,

    listAll: () => listAllTaskRecords(db),

    list: (projectId, level, user, filter) =>
      listTaskRecords(db, projectId, visibleTo(level, user, filter)),

    createUploadTarget: async (projectId, { fileName, contentType, sizeBytes }) => {
      if (sizeBytes > storageConfig.maxAudioBytes) {
        throw new PayloadTooLargeError(
          `Audio files can be at most ${Math.floor(storageConfig.maxAudioBytes / 1024 / 1024)} MB`,
        );
      }
      const storageKey = `${audioPrefix(projectId)}${randomUUID()}${safeExtension(fileName)}`;
      const signed = await storage.presignUpload(storageKey, contentType, sizeBytes);
      return {
        uploadUrl: signed.url,
        storageKey,
        headers: { "content-type": contentType },
        expiresAt: signed.expiresAt,
      };
    },

    create: async (projectId, actor, { storageKey, originalName, name }) => {
      if (!storageKey.startsWith(audioPrefix(projectId)) || storageKey.includes("..")) {
        throw new RuleViolationError("That upload doesn't belong to this project");
      }
      if (await storageKeyInUse(db, storageKey)) {
        throw new ConflictError("A task already uses this upload");
      }
      const stored = await storage.stat(storageKey);
      if (!stored) throw new RuleViolationError("The upload wasn't found; upload the file again");
      if (stored.sizeBytes > storageConfig.maxAudioBytes) {
        await discard([storageKey]);
        throw new PayloadTooLargeError("The uploaded file is larger than allowed");
      }
      const mimeType = stored.contentType ?? "application/octet-stream";
      const audio = await probeAudio(await storage.openStream(storageKey), {
        mimeType,
        sizeBytes: stored.sizeBytes,
      });
      if (!audio) {
        await discard([storageKey]);
        throw new UnsupportedMediaError("This file isn't audio that BhashaCheck can read");
      }
      const audioPeaksKey = await waveforms.generate(storageKey);
      try {
        const id = await insertTask(db, {
          projectId,
          name: name ?? nameFromFile(originalName),
          audioStorageKey: storageKey,
          audioOriginalName: originalName,
          audioMimeType: mimeType,
          audioSizeBytes: stored.sizeBytes,
          audioDurationMs: audio.durationMs,
          audioPeaksKey,
          createdBy: actor.id,
        });
        return await get(id);
      } catch (err) {
        if (isUniqueViolation(err, "tasks_audio_storage_key_unique")) {
          throw new ConflictError("A task already uses this upload");
        }
        throw err;
      }
    },

    audioLinks: async (task) => {
      const [audio, peaks] = await Promise.all([
        storage.presignDownload(task.audioStorageKey),
        task.audioPeaksKey ? storage.presignDownload(task.audioPeaksKey) : null,
      ]);
      return { audio, peaks };
    },

    generateMissingPeaks: async () => {
      const outcome: PeaksBackfill = { generated: 0, failed: 0 };
      for (const files of await listTasksWithoutPeaks(db)) {
        const key = await waveforms.generate(files.audioStorageKey);
        if (key) await setPeaksKey(db, files.id, key);
        outcome[key ? "generated" : "failed"] += 1;
      }
      return outcome;
    },

    rename: async (task, name) => {
      await updateTask(db, task.id, { name });
      return get(task.id);
    },

    remove: async (task) => {
      const files = await deleteTask(db, task.id);
      if (!files) return;
      await discard(storedKeys(files));
      await transcripts.removeForTask(task.projectId, task.id).catch((err: unknown) => {
        logger.error({ err, taskId: task.id }, "failed to delete transcript files");
      });
    },

    canEdit: (scope, user) =>
      scope.task.status !== "completed" && canWorkOn(scope.task, scope.access, user.id),

    edit: (scope, editor, work) =>
      db.transaction(async (tx) => {
        const task = await lock(tx, scope.task.id);
        assertEditable(task, scope, editor);
        if (task.status === "assigned" && isStageWorker(task, editor.id)) {
          await updateTask(tx, task.id, { status: "in_progress" });
        }
        return work(tx, task);
      }),

    lock,

    transition: (executor, taskId, patch, guard) => updateTask(executor, taskId, patch, guard),

    allocateSpeakerId: takeNextSpeakerId,

    reserveSpeakerIds: (tx, taskId, highestUsed) => raiseNextSpeakerId(tx, taskId, highestUsed + 1),

    releaseMember: (projectId, member, executor) => {
      if (member.role === "annotator") return releaseAnnotator(executor, projectId, member.user.id);
      if (member.role === "reviewer") return releaseReviewer(executor, projectId, member.user.id);
      return Promise.resolve(0);
    },

    storageKeysForProject: async (projectId) => {
      const files = await listTaskFiles(db, projectId);
      return files.flatMap(storedKeys);
    },
  };
}
