import type { Revision } from "@bhashacheck/contracts";
import type { RevisionRecord } from "./revisions.repository";

export function toRevisionDto(record: RevisionRecord): Revision {
  return {
    id: record.id,
    segmentId: record.segmentId,
    action: record.action,
    previous: record.previous,
    editedBy: { id: record.editedBy, name: record.editorName },
    editedAt: record.editedAt.toISOString(),
  };
}
