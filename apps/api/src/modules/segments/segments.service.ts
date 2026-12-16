import type {
  CreateSegmentRequest,
  SegmentSnapshot,
  UpdateSegmentRequest,
} from "@bhashacheck/contracts";
import { compareWithDraft, spokenWords } from "@bhashacheck/rsml-format";
import type { Db, Executor, Tx } from "../../db/client";
import { isForeignKeyViolation } from "../../db/errors";
import { ForbiddenError, NotFoundError, RuleViolationError } from "../../lib/errors";
import type { RevisionEntry, RevisionsService } from "../revisions/revisions.service";
import type { LockedTask } from "../tasks/tasks.repository";
import type { TaskScope, TasksService } from "../tasks/tasks.service";
import type { PublicUser } from "../users/users.repository";
import {
  countSegments,
  countUnreviewed,
  deleteSegment,
  deleteTaskSegments,
  fillAttributes,
  fillWordStats,
  type FullSegment,
  findNextSegment,
  findSegment,
  findSegmentsWithSpeaker,
  findSegmentsWithVerified,
  insertSegment,
  insertSegmentRows,
  listSegments,
  listTaskIdsToRestore,
  type SegmentRow,
  snapshotOf,
  spanning,
  updateSegment,
  updateSegments,
} from "./segments.repository";
import {
  applyPatch,
  assertMinimumLength,
  assertSplitPoint,
  assertTextLimits,
  changesContent,
  clampTime,
  fitToAudio,
  mergeSnapshots,
  sameSnapshot,
} from "./segments.rules";

export type SegmentsService = {
  list: (taskId: string, executor?: Executor) => Promise<SegmentRow[]>;
  create: (
    scope: TaskScope,
    editor: PublicUser,
    input: CreateSegmentRequest,
  ) => Promise<SegmentRow>;
  update: (
    scope: TaskScope,
    editor: PublicUser,
    segmentId: string,
    patch: UpdateSegmentRequest,
  ) => Promise<SegmentRow>;
  remove: (scope: TaskScope, editor: PublicUser, segmentId: string) => Promise<void>;
  mergeNext: (
    scope: TaskScope,
    editor: PublicUser,
    segmentId: string,
  ) => Promise<{ segment: SegmentRow; removedId: string }>;
  split: (
    scope: TaskScope,
    editor: PublicUser,
    segmentId: string,
    atMs: number,
  ) => Promise<{ updated: SegmentRow; created: SegmentRow }>;
  verifyAll: (scope: TaskScope, editor: PublicUser, verified: boolean) => Promise<number>;
  reassignSpeaker: (
    tx: Tx,
    task: LockedTask,
    editorId: string,
    from: number | null,
    to: number | null,
  ) => Promise<number>;
  count: (tx: Tx, taskId: string) => Promise<number>;
  countUnreviewed: (tx: Tx, taskId: string) => Promise<number>;
  taskIdsToRestore: () => Promise<string[]>;
  compareWithDraft: (tx: Tx, taskId: string) => Promise<void>;
  restoreAttributes: (
    tx: Tx,
    task: { id: string; audioDurationMs: number },
    drafts: readonly SegmentDraft[],
  ) => Promise<void>;
  removeAll: (tx: Tx, taskId: string, editorId: string) => Promise<number>;
  insertAll: (
    tx: Tx,
    task: { id: string; audioDurationMs: number },
    editorId: string,
    drafts: readonly SegmentDraft[],
  ) => Promise<{ inserted: number; dropped: number }>;
};

export type SegmentDraft = Omit<FullSegment, "taskId" | "updatedBy">;

async function withSpeakerCheck<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if (isForeignKeyViolation(err, "segments_speaker_fk")) {
      throw new RuleViolationError("That speaker isn't part of this task");
    }
    throw err;
  }
}

function updateEntry(row: SegmentRow): RevisionEntry {
  return { segmentId: row.id, action: "update", previous: snapshotOf(row) };
}

function isReviewer(task: LockedTask, editor: PublicUser): boolean {
  return task.reviewerId === editor.id;
}

function assertMayMarkVerified(task: LockedTask, editor: PublicUser): void {
  if (task.assigneeId !== editor.id) {
    throw new ForbiddenError("Only the assigned annotator can change the verified box");
  }
}

function assertMayMarkReviewed(task: LockedTask, editor: PublicUser): void {
  if (task.stage !== "verification") {
    throw new RuleViolationError("Segments can only be reviewed during verification");
  }
  if (!isReviewer(task, editor)) {
    throw new ForbiddenError("Only the assigned reviewer can change the reviewed box");
  }
}

export function createSegmentsService({
  db,
  tasks,
  revisions,
}: {
  db: Db;
  tasks: TasksService;
  revisions: RevisionsService;
}): SegmentsService {
  async function requireSegment(tx: Tx, taskId: string, segmentId: string): Promise<SegmentRow> {
    const segment = await findSegment(tx, taskId, segmentId);
    if (!segment) throw new NotFoundError("Segment not found");
    return segment;
  }

  async function recompare(tx: Tx, taskId: string): Promise<void> {
    const draft = await tasks.draftText(tx, taskId);
    const rows = await listSegments(tx, taskId);
    const draftWords = draft ? draft.split(" ") : [];
    const compared = compareWithDraft(
      rows.map((row) => spokenWords(row.rsml)),
      draftWords,
    );
    for (const [index, row] of rows.entries()) {
      const counted = compared[index];
      if (!counted) continue;
      const stats = {
        words: counted.words,
        draftWords: draft ? counted.draftWords : null,
        wordErrors: draft ? counted.errors : null,
      };
      const unchanged =
        row.words === stats.words &&
        row.draftWords === stats.draftWords &&
        row.wordErrors === stats.wordErrors;
      if (!unchanged) await fillWordStats(tx, row.id, stats);
    }
  }

  async function changeMany(
    tx: Tx,
    taskId: string,
    editorId: string,
    targets: SegmentRow[],
    change: Partial<SegmentSnapshot>,
  ): Promise<number> {
    await revisions.record(tx, taskId, editorId, targets.map(updateEntry));
    await updateSegments(
      tx,
      taskId,
      targets.map((row) => row.id),
      { ...change, updatedBy: editorId },
    );
    return targets.length;
  }

  return {
    list: (taskId, executor = db) => listSegments(executor, taskId),

    create: (scope, editor, input) =>
      withSpeakerCheck(
        tasks.edit(scope, editor, async (tx, locked) => {
          const startMs = clampTime(input.startMs, locked.audioDurationMs);
          const endMs = clampTime(input.endMs, locked.audioDurationMs);
          assertMinimumLength(startMs, endMs);
          const segment = await insertSegment(tx, {
            taskId: locked.id,
            startMs,
            endMs,
            speakerId: input.speakerId === undefined ? "default" : input.speakerId,
            updatedBy: editor.id,
          });
          await revisions.record(tx, locked.id, editor.id, [
            { segmentId: segment.id, action: "create", previous: null },
          ]);
          await recompare(tx, locked.id);
          return segment;
        }),
      ),

    update: (scope, editor, segmentId, patch) =>
      withSpeakerCheck(
        tasks.edit(scope, editor, async (tx, locked) => {
          const current = await requireSegment(tx, locked.id, segmentId);
          const next = applyPatch(snapshotOf(current), patch, locked.audioDurationMs);
          if (sameSnapshot(snapshotOf(current), next)) return current;
          if (next.verified !== current.verified) assertMayMarkVerified(locked, editor);
          if (next.reviewed !== current.reviewed) assertMayMarkReviewed(locked, editor);
          const outdated =
            patch.reviewed === undefined &&
            !isReviewer(locked, editor) &&
            changesContent(snapshotOf(current), next);
          if (outdated) next.reviewed = false;
          await revisions.record(tx, locked.id, editor.id, [updateEntry(current)]);
          const updated = await updateSegment(tx, locked.id, segmentId, {
            ...next,
            updatedBy: editor.id,
          });
          if (next.rsml !== current.rsml || next.startMs !== current.startMs) {
            await recompare(tx, locked.id);
          }
          return updated;
        }),
      ),

    remove: (scope, editor, segmentId) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        const current = await requireSegment(tx, locked.id, segmentId);
        await revisions.record(tx, locked.id, editor.id, [
          { segmentId, action: "delete", previous: snapshotOf(current) },
        ]);
        await deleteSegment(tx, locked.id, segmentId);
        await recompare(tx, locked.id);
      }),

    mergeNext: (scope, editor, segmentId) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        const current = await requireSegment(tx, locked.id, segmentId);
        const next = await findNextSegment(tx, current);
        if (!next) throw new RuleViolationError("The last segment has nothing after it to merge");
        await revisions.record(tx, locked.id, editor.id, [
          { segmentId: current.id, action: "merge", previous: snapshotOf(current) },
          { segmentId: next.id, action: "delete", previous: snapshotOf(next) },
        ]);
        await deleteSegment(tx, locked.id, next.id);
        const merged = mergeSnapshots(snapshotOf(current), snapshotOf(next));
        const segment = await updateSegment(tx, locked.id, current.id, {
          ...merged,
          verified:
            locked.stage === "verification" &&
            isReviewer(locked, editor) &&
            current.verified &&
            next.verified,
          reviewed: merged.reviewed && isReviewer(locked, editor),
          attributes: {},
          updatedBy: editor.id,
        });
        await recompare(tx, locked.id);
        return { segment, removedId: next.id };
      }),

    split: (scope, editor, segmentId, atMs) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        const current = await requireSegment(tx, locked.id, segmentId);
        assertSplitPoint(snapshotOf(current), atMs);
        const inReview = locked.stage === "verification" && isReviewer(locked, editor);
        const reviewed = current.reviewed && isReviewer(locked, editor);
        const updated = await updateSegment(tx, locked.id, current.id, {
          endMs: atMs,
          verified: inReview && current.verified,
          reviewed,
          attributes: {},
          updatedBy: editor.id,
        });
        const created = await insertSegment(tx, {
          taskId: locked.id,
          startMs: atMs,
          endMs: current.endMs,
          speakerId: current.speakerId,
          verified: inReview && current.verified,
          reviewed,
          updatedBy: editor.id,
        });
        await revisions.record(tx, locked.id, editor.id, [
          { segmentId: current.id, action: "split", previous: snapshotOf(current) },
          { segmentId: created.id, action: "create", previous: null },
        ]);
        await recompare(tx, locked.id);
        return { updated, created };
      }),

    verifyAll: (scope, editor, verified) =>
      tasks.edit(scope, editor, async (tx, locked) => {
        assertMayMarkVerified(locked, editor);
        const targets = await findSegmentsWithVerified(tx, locked.id, !verified);
        return changeMany(tx, locked.id, editor.id, targets, { verified });
      }),

    reassignSpeaker: async (tx, task, editorId, from, to) => {
      const targets = await findSegmentsWithSpeaker(tx, task.id, from);
      const stale = task.reviewerId === editorId ? {} : { reviewed: false };
      return changeMany(tx, task.id, editorId, targets, { speakerId: to, ...stale });
    },

    count: countSegments,

    countUnreviewed,

    taskIdsToRestore: () => listTaskIdsToRestore(db),

    compareWithDraft: recompare,

    restoreAttributes: async (tx, task, drafts) => {
      for (const draft of drafts) {
        const fitted = fitToAudio(draft, task.audioDurationMs);
        if (!fitted) continue;
        const { startMs, endMs, attributes } = fitted;
        await fillAttributes(tx, task.id, attributes ?? {}, ...spanning(startMs, endMs));
      }
      await fillAttributes(tx, task.id, {});
    },

    removeAll: async (tx, taskId, editorId) => {
      const removed = await deleteTaskSegments(tx, taskId);
      await revisions.record(
        tx,
        taskId,
        editorId,
        removed.map((row) => ({ segmentId: row.id, action: "delete", previous: snapshotOf(row) })),
      );
      return removed.length;
    },

    insertAll: async (tx, task, editorId, drafts) => {
      drafts.forEach((draft, index) => assertTextLimits(draft, index + 1));
      const fitted = drafts.flatMap((draft) => {
        const segment = fitToAudio(draft, task.audioDurationMs);
        return segment ? [{ ...segment, taskId: task.id, updatedBy: editorId }] : [];
      });
      const ids = await withSpeakerCheck(insertSegmentRows(tx, fitted));
      await revisions.record(
        tx,
        task.id,
        editorId,
        ids.map((segmentId) => ({ segmentId, action: "create", previous: null })),
      );
      await recompare(tx, task.id);
      return { inserted: ids.length, dropped: drafts.length - fitted.length };
    },
  };
}
