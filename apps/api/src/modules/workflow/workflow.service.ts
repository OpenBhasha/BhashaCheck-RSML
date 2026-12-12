import type { MemberRole, TaskStage, TaskStatus, VersionEvent } from "@bhashacheck/contracts";
import type { Db, Tx } from "../../db/client";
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
  async function move(
    task: TaskRecord,
    patch: TaskPatch,
    guard: TaskGuard,
    verb: string,
  ): Promise<TaskRecord> {
    if (!(await tasks.transition(db, task.id, patch, guard))) {
      const current = await tasks.get(task.id);
      throw new ConflictError(`This task is ${describe(current)}, so it can't be ${verb}`);
    }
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

  async function assertMember(projectId: string, userId: string, role: MemberRole): Promise<void> {
    const member = await projects.member(projectId, userId);
    if (!member?.roles.includes(role) || member.user.status !== "approved") {
      throw new RuleViolationError(`Only approved ${role}s in this project can be assigned`);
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
    assign: async (scope, userId) => {
      const { task } = scope;
      if (task.stage !== "transcription") {
        throw new ConflictError("This task has left transcription, so its annotator can't change");
      }
      if (userId === task.assigneeId) return task;
      if (userId === null) {
        return move(
          task,
          { status: "unassigned", assigneeId: null },
          { stage: "transcription", statuses: ["assigned", "in_progress"] },
          "unassigned",
        );
      }
      await assertMember(task.projectId, userId, "annotator");
      return move(
        task,
        { status: "assigned", assigneeId: userId },
        { stage: "transcription", statuses: UNFINISHED },
        "assigned",
      );
    },

    assignReviewer: async (scope, userId) => {
      const { task } = scope;
      if (task.status === "completed") {
        throw new ConflictError("Reopen the task before changing its reviewer");
      }
      if (userId === task.reviewerId) return task;
      if (userId !== null) await assertMember(task.projectId, userId, "reviewer");
      const guard = { stage: task.stage, statuses: UNFINISHED };
      if (task.stage === "transcription") {
        return move(task, { reviewerId: userId }, guard, "given a reviewer");
      }
      const status = userId === null ? "unassigned" : "assigned";
      return move(task, { status, reviewerId: userId }, guard, "given a reviewer");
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
