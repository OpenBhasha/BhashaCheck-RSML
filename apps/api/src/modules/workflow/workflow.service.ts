import type { TaskRole, TaskStage, TaskStatus, VersionEvent } from "@bhashacheck/contracts";
import type { Db, Executor, Tx } from "../../db/client";
import type { EditSessionsService } from "../editSessions/editSessions.service";
import {
  ConflictError,
  ForbiddenError,
  RuleViolationError,
  StorageWriteError,
} from "../../lib/errors";
import type { Logger } from "../../lib/logger";
import { canWorkOn } from "../access/access.service";
import type { ProjectsService } from "../projects/projects.service";
import type { SegmentsService } from "../segments/segments.service";
import type { SpeakersService } from "../speakers/speakers.service";
import type { LockedTask, TaskGuard, TaskPatch, TaskRecord } from "../tasks/tasks.repository";
import type { TaskScope, TasksService } from "../tasks/tasks.service";
import {
  commitAuthor,
  type PreparedCommit,
  type TranscriptsService,
} from "../transcripts/transcripts.service";
import type { EditorSettings } from "../projects/projects.service";
import type { PublicUser } from "../users/users.repository";

export type WorkflowService = {
  assign: (scope: TaskScope, userId: string | null) => Promise<TaskRecord>;
  assignReviewer: (scope: TaskScope, userId: string | null) => Promise<TaskRecord>;
  assignIn: (executor: Executor, task: LockedTask, role: TaskRole, userId: string) => Promise<void>;
  start: (scope: TaskScope, user: PublicUser) => Promise<TaskRecord>;
  submit: (scope: TaskScope, user: PublicUser, message: string) => Promise<TaskRecord>;
  sendBack: (scope: TaskScope, user: PublicUser, message: string) => Promise<TaskRecord>;
  reopen: (scope: TaskScope) => Promise<TaskRecord>;
};

type CommitStep = {
  verb: string;
  stage: TaskStage | null;
  statuses: readonly TaskStatus[];
  event: (task: LockedTask) => VersionEvent;
  next: (task: LockedTask) => TaskPatch;
};

type Commit = { prepared: PreparedCommit; undo: TaskPatch; undoGuard: TaskGuard };

const UNFINISHED: readonly TaskStatus[] = ["unassigned", "assigned", "in_progress"];

const STATUS_WORDS: Record<TaskStatus, string> = {
  unassigned: "unassigned",
  assigned: "assigned",
  in_progress: "in progress",
  completed: "completed",
};

function describe(task: Pick<TaskRecord, "stage" | "status">): string {
  if (task.status === "completed") return "completed";
  return `in ${task.stage} and ${STATUS_WORDS[task.status]}`;
}

function nextAfterSubmit(task: LockedTask): TaskPatch {
  if (task.stage === "transcription") {
    return { stage: "verification", status: task.reviewerId ? "assigned" : "unassigned" };
  }
  return { status: "completed", completedAt: new Date() };
}

type Assignment = { patch: TaskPatch; guard: TaskGuard; verb: string };

function annotatorChange(task: LockedTask, userId: string | null): Assignment | null {
  if (task.stage !== "transcription") {
    throw new ConflictError("This task has left transcription, so its annotator can't change");
  }
  if (userId === task.assigneeId) return null;
  if (userId === null) {
    return {
      patch: { status: "unassigned", assigneeId: null },
      guard: { stage: "transcription", statuses: ["assigned", "in_progress"] },
      verb: "unassigned",
    };
  }
  return {
    patch: { status: "assigned", assigneeId: userId },
    guard: { stage: "transcription", statuses: UNFINISHED },
    verb: "assigned",
  };
}

function reviewerChange(task: LockedTask, userId: string | null): Assignment | null {
  if (task.status === "completed") {
    throw new ConflictError("Reopen the task before changing its reviewer");
  }
  if (userId === task.reviewerId) return null;
  const guard = { stage: task.stage, statuses: UNFINISHED };
  const verb = "given a reviewer";
  if (task.stage === "transcription") return { patch: { reviewerId: userId }, guard, verb };
  const status = userId === null ? "unassigned" : "assigned";
  return { patch: { status, reviewerId: userId }, guard, verb };
}

const CHANGES = { annotator: annotatorChange, reviewer: reviewerChange };

const SUBMIT: CommitStep = {
  verb: "submitted",
  stage: null,
  statuses: ["in_progress"],
  event: (task) => (task.stage === "transcription" ? "submitted" : "approved"),
  next: nextAfterSubmit,
};

const SEND_BACK: CommitStep = {
  verb: "sent back",
  stage: "verification",
  statuses: UNFINISHED,
  event: () => "sent_back",
  next: () => ({ stage: "transcription", status: "assigned" }),
};

export function createWorkflowService({
  db,
  tasks,
  projects,
  speakers,
  segments,
  transcripts,
  editSessions,
  logger,
}: {
  db: Db;
  tasks: TasksService;
  projects: ProjectsService;
  speakers: SpeakersService;
  segments: SegmentsService;
  transcripts: TranscriptsService;
  editSessions: EditSessionsService;
  logger: Logger;
}): WorkflowService {
  async function apply(
    executor: Executor,
    taskId: string,
    { patch, guard, verb }: Assignment,
  ): Promise<void> {
    if (!(await tasks.transition(executor, taskId, patch, guard))) {
      const current = await tasks.get(taskId);
      throw new ConflictError(`This task is ${describe(current)}, so it can't be ${verb}`);
    }
  }

  async function move(
    task: TaskRecord,
    patch: TaskPatch,
    guard: TaskGuard,
    verb: string,
  ): Promise<TaskRecord> {
    await apply(db, task.id, { patch, guard, verb });
    return tasks.get(task.id);
  }

  async function reassign(
    task: TaskRecord,
    role: TaskRole,
    userId: string | null,
  ): Promise<TaskRecord> {
    const change = CHANGES[role](task, userId);
    if (!change) return task;
    if (userId !== null) await assertMember(task.projectId, userId, role);
    await apply(db, task.id, change);
    return tasks.get(task.id);
  }

  function assertWorker(scope: TaskScope, user: PublicUser): void {
    if (!canWorkOn(scope.task, scope.access, user.id)) {
      throw new ForbiddenError(
        scope.task.stage === "transcription"
          ? "Only the task's annotator or a project admin can do this"
          : "Only the task's reviewer or a project admin can do this",
      );
    }
  }

  async function assertMember(projectId: string, userId: string, role: TaskRole): Promise<void> {
    const member = await projects.member(projectId, userId);
    const eligible = member?.roles.some((held) => held === role || held === "admin");
    if (!eligible || member?.user.status !== "approved") {
      throw new RuleViolationError(
        `Only approved ${role}s and admins of this project can be assigned`,
      );
    }
  }

  async function lockAndCommit(
    tx: Tx,
    scope: TaskScope,
    user: PublicUser,
    step: CommitStep,
    message: string,
    settings: EditorSettings,
  ): Promise<Commit> {
    const task = await tasks.lock(tx, scope.task.id);
    if ((step.stage && task.stage !== step.stage) || !step.statuses.includes(task.status)) {
      throw new ConflictError(`This task is ${describe(task)}, so it can't be ${step.verb}`);
    }
    if (step === SUBMIT && task.stage === "verification") {
      const left = await segments.countUnreviewed(tx, task.id);
      if (left > 0) {
        throw new RuleViolationError(
          `Tick every segment as reviewed before approving: ${left} left`,
        );
      }
    }
    const next = step.next(task);
    await tasks.transition(
      tx,
      task.id,
      { ...next, pendingEditorId: null, pendingEditorRole: null, pendingEditAt: null },
      { stage: task.stage, statuses: step.statuses },
    );
    const prepared = await transcripts.prepare(tx, {
      task: scope.task,
      stage: task.stage,
      event: step.event(task),
      author: commitAuthor(task, user),
      message,
      document: {
        speakers: await speakers.list(task.id, tx),
        segments: await segments.list(task.id, tx),
        settings,
      },
    });
    return {
      prepared,
      undo: { stage: task.stage, status: task.status, completedAt: null },
      undoGuard: { stage: next.stage ?? task.stage, statuses: [next.status ?? task.status] },
    };
  }

  async function commitTransition(
    scope: TaskScope,
    user: PublicUser,
    step: CommitStep,
    message: string,
  ): Promise<TaskRecord> {
    assertWorker(scope, user);
    await editSessions.closeOthers(scope, user);
    const settings = await projects.editorSettings(scope.task.projectId);
    const commit = await db.transaction((tx) =>
      lockAndCommit(tx, scope, user, step, message, settings),
    );
    try {
      await transcripts.publish(commit.prepared);
    } catch (err) {
      logger.error({ err, taskId: scope.task.id }, "failed to save the RSML file; undoing");
      await transcripts.abandon(commit.prepared);
      await tasks.transition(db, scope.task.id, commit.undo, commit.undoGuard);
      throw new StorageWriteError(
        `The RSML file couldn't be saved, so the task wasn't ${step.verb}. Try again.`,
      );
    }
    return tasks.get(scope.task.id);
  }

  return {
    assign: (scope, userId) => reassign(scope.task, "annotator", userId),

    assignReviewer: (scope, userId) => reassign(scope.task, "reviewer", userId),

    assignIn: async (executor, task, role, userId) => {
      const change = CHANGES[role](task, userId);
      if (change) await apply(executor, task.id, change);
    },

    start: (scope, user) => {
      assertWorker(scope, user);
      return move(
        scope.task,
        { status: "in_progress" },
        { stage: scope.task.stage, statuses: ["assigned"] },
        "started",
      );
    },

    submit: (scope, user, message) => commitTransition(scope, user, SUBMIT, message),

    sendBack: (scope, user, message) => commitTransition(scope, user, SEND_BACK, message),

    reopen: (scope) =>
      move(
        scope.task,
        { status: "assigned", completedAt: null },
        { stage: "verification", statuses: ["completed"] },
        "reopened",
      ),
  };
}
