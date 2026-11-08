import { randomUUID } from "node:crypto";
import path from "node:path";
import type {
  CreateTaskRequest,
  ListTasksQuery,
  ProjectAccess,
  TaskStatus,
  TaskUploadRequest,
} from "@bhashacheck/contracts";
import type { StorageConfig } from "../../config/env";
import type { Db, Executor } from "../../db/client";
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
import type { AccessService } from "../access/access.service";
import type { PublicUser } from "../users/users.repository";
import {
  deleteTask,
  findTaskRecord,
  insertTask,
  isAssignableAnnotator,
  listTaskRecords,
  storageKeyInUse,
  storageKeysForProject,
  type TaskPatch,
  type TaskRecord,
  unassignUnfinishedTasks,
  updateTask,
} from "./tasks.repository";

export type TaskScope = { task: TaskRecord; access: ProjectAccess };

export type UploadTarget = {
  uploadUrl: string;
  storageKey: string;
  headers: Record<string, string>;
  expiresAt: Date;
};

export type TasksService = {
  findAccessible: (taskId: string, user: PublicUser) => Promise<TaskScope | null>;
  list: (
    projectId: string,
    access: ProjectAccess,
    user: PublicUser,
    filter: ListTasksQuery,
  ) => Promise<TaskRecord[]>;
  createUploadTarget: (projectId: string, input: TaskUploadRequest) => Promise<UploadTarget>;
  create: (projectId: string, actor: PublicUser, input: CreateTaskRequest) => Promise<TaskRecord>;
  audioUrl: (task: TaskRecord) => Promise<SignedUrl>;
  rename: (task: TaskRecord, name: string) => Promise<TaskRecord>;
  remove: (task: TaskRecord) => Promise<void>;
  assign: (task: TaskRecord, userId: string | null) => Promise<TaskRecord>;
  start: (scope: TaskScope, user: PublicUser) => Promise<TaskRecord>;
  submit: (scope: TaskScope, user: PublicUser) => Promise<TaskRecord>;
  reopen: (task: TaskRecord) => Promise<TaskRecord>;
  unassignUnfinished: (projectId: string, userId: string, executor: Executor) => Promise<number>;
  storageKeysForProject: (projectId: string) => Promise<string[]>;
};

const STATUS_WORDS: Record<TaskStatus, string> = {
  unassigned: "unassigned",
  assigned: "assigned",
  in_progress: "in progress",
  completed: "completed",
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

export function createTasksService({
  db,
  storage,
  storageConfig,
  access,
  logger,
}: {
  db: Db;
  storage: ObjectStorage;
  storageConfig: StorageConfig;
  access: AccessService;
  logger: Logger;
}): TasksService {
  async function reload(taskId: string): Promise<TaskRecord> {
    const record = await findTaskRecord(db, taskId);
    if (!record) throw new NotFoundError("Task not found");
    return record;
  }

  async function transition(
    task: TaskRecord,
    from: readonly TaskStatus[],
    patch: TaskPatch,
    verb: string,
  ): Promise<TaskRecord> {
    if (!(await updateTask(db, task.id, patch, from))) {
      const current = await reload(task.id);
      throw new ConflictError(
        `This task is ${STATUS_WORDS[current.status]}, so it can't be ${verb}`,
      );
    }
    return reload(task.id);
  }

  function assertParticipant(scope: TaskScope, user: PublicUser): void {
    if (scope.access !== "manage" && scope.task.assigneeId !== user.id) {
      throw new ForbiddenError("Only the assigned annotator can work on this task");
    }
  }

  async function discard(key: string): Promise<void> {
    await storage.remove([key]).catch((err: unknown) => {
      logger.error({ err, key }, "failed to delete audio object");
    });
  }

  return {
    findAccessible: async (taskId, user) => {
      const task = await findTaskRecord(db, taskId);
      if (!task) return null;
      const level = await access.taskAccess(task, user);
      return level ? { task, access: level } : null;
    },

    list: (projectId, level, user, filter) =>
      listTaskRecords(db, projectId, {
        status: filter.status,
        assigneeId: level === "annotate" ? user.id : filter.assigneeId,
      }),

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
        await discard(storageKey);
        throw new PayloadTooLargeError("The uploaded file is larger than allowed");
      }
      const mimeType = stored.contentType ?? "application/octet-stream";
      const audio = await probeAudio(await storage.openStream(storageKey), {
        mimeType,
        sizeBytes: stored.sizeBytes,
      });
      if (!audio) {
        await discard(storageKey);
        throw new UnsupportedMediaError("This file isn't audio that BhashaCheck can read");
      }
      try {
        const id = await insertTask(db, {
          projectId,
          name: name ?? nameFromFile(originalName),
          audioStorageKey: storageKey,
          audioOriginalName: originalName,
          audioMimeType: mimeType,
          audioSizeBytes: stored.sizeBytes,
          audioDurationMs: audio.durationMs,
          createdBy: actor.id,
        });
        return reload(id);
      } catch (err) {
        if (isUniqueViolation(err, "tasks_audio_storage_key_unique")) {
          throw new ConflictError("A task already uses this upload");
        }
        throw err;
      }
    },

    audioUrl: (task) => storage.presignDownload(task.audioStorageKey),

    rename: async (task, name) => {
      await updateTask(db, task.id, { name });
      return reload(task.id);
    },

    remove: async (task) => {
      const key = await deleteTask(db, task.id);
      if (key) await discard(key);
    },

    assign: async (task, userId) => {
      if (task.status === "completed") {
        throw new ConflictError("Reopen the task before reassigning it");
      }
      if (userId === null) {
        if (task.status === "unassigned") return task;
        return transition(
          task,
          ["assigned", "in_progress"],
          { status: "unassigned", assigneeId: null },
          "unassigned",
        );
      }
      if (userId === task.assigneeId) return task;
      if (!(await isAssignableAnnotator(db, task.projectId, userId))) {
        throw new RuleViolationError("Only approved annotators in this project can be assigned");
      }
      return transition(
        task,
        ["unassigned", "assigned", "in_progress"],
        { status: "assigned", assigneeId: userId },
        "assigned",
      );
    },

    start: (scope, user) => {
      assertParticipant(scope, user);
      return transition(scope.task, ["assigned"], { status: "in_progress" }, "started");
    },

    submit: (scope, user) => {
      assertParticipant(scope, user);
      return transition(
        scope.task,
        ["in_progress"],
        { status: "completed", completedAt: new Date() },
        "submitted",
      );
    },

    reopen: (task) =>
      transition(task, ["completed"], { status: "assigned", completedAt: null }, "reopened"),

    unassignUnfinished: (projectId, userId, executor) =>
      unassignUnfinishedTasks(executor, projectId, userId),

    storageKeysForProject: (projectId) => storageKeysForProject(db, projectId),
  };
}
