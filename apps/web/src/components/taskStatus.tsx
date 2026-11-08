import type { TaskStatus } from "@bhashacheck/contracts";
import { TASK_STATUS_LABELS } from "@/lib/labels";

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <span className={`status-badge task-${status}`}>{TASK_STATUS_LABELS[status]}</span>;
}
