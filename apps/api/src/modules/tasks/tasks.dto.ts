import type { ProjectAccess, Task } from "@bhashacheck/contracts";
import type { TaskRecord } from "./tasks.repository";

function person(id: string | null, name: string | null): Task["assignee"] {
  return id && name ? { id, name } : null;
}

function withoutActivity(progress: Task["progress"]): Task["progress"] {
  return { ...progress, activeMs: 0, activeByPerson: [] };
}

export function seesActivity(record: TaskRecord, access: ProjectAccess, userId: string): boolean {
  if (access === "manage") return true;
  return access !== "view" && (record.assigneeId === userId || record.reviewerId === userId);
}

export function toTaskDto(record: TaskRecord, { activity = true } = {}): Task {
  return {
    id: record.id,
    projectId: record.projectId,
    name: record.name,
    stage: record.stage,
    status: record.status,
    assignee: person(record.assigneeId, record.assigneeName),
    reviewer: person(record.reviewerId, record.reviewerName),
    metadata: record.metadata,
    scores: record.scores,
    progress: activity ? record.progress : withoutActivity(record.progress),
    audio: {
      originalName: record.audioOriginalName,
      mimeType: record.audioMimeType,
      sizeBytes: record.audioSizeBytes,
      durationMs: record.audioDurationMs,
    },
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
  };
}
