import type { RevisionAction, SegmentSnapshot } from "@bhashacheck/contracts";
import type { Db, Tx } from "../../db/client";
import {
  insertRevisions,
  listSegmentRevisions,
  listTaskRevisions,
  type RevisionRecord,
  segmentsWithRecentUpdateBy,
} from "./revisions.repository";

export type RevisionEntry = {
  segmentId: string;
  action: RevisionAction;
  previous: SegmentSnapshot | null;
};

export type RevisionPage = { revisions: RevisionRecord[]; nextCursor: number | null };

export type RevisionsService = {
  record: (tx: Tx, taskId: string, editorId: string, entries: RevisionEntry[]) => Promise<void>;
  forSegment: (taskId: string, segmentId: string) => Promise<RevisionRecord[]>;
  forTask: (taskId: string, cursor: number | undefined) => Promise<RevisionPage>;
};

const PAGE_SIZE = 50;

export function createRevisionsService({ db }: { db: Db }): RevisionsService {
  return {
    record: async (tx, taskId, editorId, entries) => {
      const updatedIds = entries
        .filter((entry) => entry.action === "update")
        .map((entry) => entry.segmentId);
      const collapsed = await segmentsWithRecentUpdateBy(tx, updatedIds, editorId);
      await insertRevisions(
        tx,
        entries
          .filter((entry) => entry.action !== "update" || !collapsed.has(entry.segmentId))
          .map((entry) => ({ ...entry, taskId, editedBy: editorId })),
      );
    },

    forSegment: (taskId, segmentId) => listSegmentRevisions(db, taskId, segmentId),

    forTask: async (taskId, cursor) => {
      const rows = await listTaskRevisions(db, taskId, { before: cursor, limit: PAGE_SIZE + 1 });
      const revisions = rows.slice(0, PAGE_SIZE);
      const last = revisions.at(-1);
      return {
        revisions,
        nextCursor: rows.length > PAGE_SIZE && last ? last.id : null,
      };
    },
  };
}
