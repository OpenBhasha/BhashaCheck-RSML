import type { Task, TaskStatus } from "@bhashacheck/contracts";
import { TASK_STAGE_LABELS, TASK_STATUS_LABELS } from "@/lib/labels";

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <span className={`status-badge task-${status}`}>{TASK_STATUS_LABELS[status]}</span>;
}

export function TaskStageBadges({ task }: { task: Pick<Task, "stage" | "status"> }) {
  return (
    <span className="task-badges">
      {task.status === "completed" ? null : (
        <span className={`status-badge stage-${task.stage}`}>{TASK_STAGE_LABELS[task.stage]}</span>
      )}
      <TaskStatusBadge status={task.status} />
    </span>
  );
}
