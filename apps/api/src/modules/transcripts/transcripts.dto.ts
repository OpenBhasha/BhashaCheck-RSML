import type { TranscriptVersion } from "@bhashacheck/contracts";
import type { VersionRow } from "./transcripts.repository";

function credited(id: string | null, name: string | null): TranscriptVersion["annotator"] {
  return id === null ? null : { id, name: name ?? "" };
}

export function toVersionDto(row: VersionRow): TranscriptVersion {
  return {
    number: row.number,
    stage: row.stage,
    event: row.event,
    author: { id: row.authorId, name: row.authorName, role: row.authorRole },
    annotator: credited(row.annotatorId, row.annotatorName),
    reviewer: credited(row.reviewerId, row.reviewerName),
    message: row.message,
    restoredFrom: row.restoredFrom,
    sha256: row.sha256,
    parentSha256: row.parentSha256,
    sizeBytes: row.sizeBytes,
    stats: {
      segments: row.segmentCount,
      verified: row.verifiedCount,
      flagged: row.flaggedCount,
      speakers: row.speakerCount,
    },
    createdAt: row.createdAt.toISOString(),
  };
}
