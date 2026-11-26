import type { MemberRole, TaskStage, TaskStatus } from "@bhashacheck/contracts";
import type { RsmlAnnotation, RsmlPerson } from "@bhashacheck/rsml-format";
import type { Db, Tx } from "../../db/client";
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
import type { TranscriptDocument, TranscriptsService } from "../transcripts/transcripts.service";
import type { PublicUser } from "../users/users.repository";

export type WorkflowService = {
  assign: (scope: TaskScope, userId: string | null) => Promise<TaskRecord>;
  assignReviewer: (scope: TaskScope, userId: string | null) => Promise<TaskRecord>;
  start: (scope: TaskScope, user: PublicUser) => Promise<TaskRecord>;
  submit: (scope: TaskScope, user: PublicUser) => Promise<TaskRecord>;
  sendBack: (scope: TaskScope, user: PublicUser) => Promise<TaskRecord>;
  reopen: (scope: TaskScope) => Promise<TaskRecord>;
};

type Submission = {
  stage: TaskStage;
  undo: TaskPatch;
  undoGuard: TaskGuard;
  document: Omit<TranscriptDocument, "settings" | "annotation">;
};

const UNFINISHED: readonly TaskStatus[] = ["unassigned", "assigned", "in_progress"];

function person(id: string | null, name: string | null): RsmlPerson | null {
  return id === null ? null : { id, name: name ?? "" };
}

function creditsFor(task: TaskRecord, stage: TaskStage): RsmlAnnotation {
  const annotator = person(task.assigneeId, task.assigneeName);
  if (stage === "transcription") return { annotator };
  return { annotator, reviewer: person(task.reviewerId, task.reviewerName) };
}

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

export function createWorkflowService({
  db,
  tasks,
  projects,
  speakers,
  segments,
  transcripts,
  logger,
}: {
  db: Db;
  tasks: TasksService;
  projects: ProjectsService;
  speakers: SpeakersService;
  segments: SegmentsService;
  transcripts: TranscriptsService;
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
    if (member?.role !== role || member.user.status !== "approved") {
      throw new RuleViolationError(`Only approved ${role}s in this project can be assigned`);
    }
  }

  async function lockForSubmit(tx: Tx, scope: TaskScope): Promise<Submission> {
    const task = await tasks.lock(tx, scope.task.id);
    if (task.status !== "in_progress") {
      throw new ConflictError(`This task is ${describe(task)}, so it can't be submitted`);
    }
    const next = nextAfterSubmit(task);
    await tasks.transition(tx, task.id, next, { stage: task.stage, statuses: ["in_progress"] });
    return {
      stage: task.stage,
      undo: { stage: task.stage, status: "in_progress", completedAt: null },
      undoGuard: { stage: next.stage ?? task.stage, statuses: [next.status ?? task.status] },
      document: {
        speakers: await speakers.list(task.id, tx),
        segments: await segments.list(task.id, tx),
      },
    };
  }

  async function saveTranscript(task: TaskRecord, submission: Submission): Promise<void> {
    try {
      const settings = await projects.editorSettings(task.projectId);
      await transcripts.save(task.projectId, task.id, submission.stage, {
        ...submission.document,
        settings,
        annotation: creditsFor(task, submission.stage),
      });
    } catch (err) {
      logger.error({ err, taskId: task.id }, "failed to save the RSML file; undoing the submit");
      await tasks.transition(db, task.id, submission.undo, submission.undoGuard);
      throw new StorageWriteError(
        "The RSML file couldn't be saved, so the task wasn't submitted. Try again.",
      );
    }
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

    submit: async (scope, user) => {
      assertWorker(scope, user);
      const submission = await db.transaction((tx) => lockForSubmit(tx, scope));
      await saveTranscript(scope.task, submission);
      return tasks.get(scope.task.id);
    },

    sendBack: (scope, user) => {
      assertWorker(scope, user);
      return move(
        scope.task,
        { stage: "transcription", status: "assigned" },
        { stage: "verification", statuses: UNFINISHED },
        "sent back",
      );
    },

    reopen: (scope) =>
      move(
        scope.task,
        { status: "assigned", completedAt: null },
        { stage: "verification", statuses: ["completed"] },
        "reopened",
      ),
  };
}
