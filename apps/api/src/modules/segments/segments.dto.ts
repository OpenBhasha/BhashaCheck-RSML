import type { Segment } from "@bhashacheck/contracts";
import { type SegmentRow, snapshotOf } from "./segments.repository";

export function toSegmentDto(row: SegmentRow): Segment {
  return { id: row.id, ...snapshotOf(row), updatedAt: row.updatedAt.toISOString() };
}
