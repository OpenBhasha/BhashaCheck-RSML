import type { Task } from "@bhashacheck/contracts";
import type { TaskRecord } from "./tasks.repository";

export function toTaskDto(record: TaskRecord): Task {
  return {
    id: record.id,
    projectId: record.projectId,
    name: record.name,
    status: record.status,
    assignee:
      record.assigneeId && record.assigneeName
        ? { id: record.assigneeId, name: record.assigneeName }
        : null,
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
