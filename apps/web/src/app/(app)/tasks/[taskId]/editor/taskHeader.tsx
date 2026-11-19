import type { TaskDetailResponse } from "@bhashacheck/contracts";
import Link from "next/link";
import { useState } from "react";
import { TaskStageBadges } from "@/components/taskStatus";
import type { Transition } from "./useEditorActions";

type Action = { transition: Transition; label: string; primary: boolean; confirm?: string };

function availableActions(detail: TaskDetailResponse, userId: string): Action[] {
  const { task, project } = detail;
  const manage = project.access === "manage";
  const worker = task.stage === "transcription" ? task.assignee?.id : task.reviewer?.id;
  const canWork = manage || worker === userId;
  const actions: Action[] = [];
  if (task.status === "assigned" && canWork) {
    actions.push({ transition: "start", label: "Start task", primary: true });
  }
  if (task.status === "in_progress" && canWork) {
    actions.push(
      task.stage === "transcription"
        ? {
            transition: "submit",
            label: "Submit for verification",
            primary: true,
            confirm: "Submit this transcription for verification? You won't be able to edit it.",
          }
        : {
            transition: "submit",
            label: "Approve",
            primary: true,
            confirm: "Approve this task? It becomes read-only until an admin reopens it.",
          },
    );
  }
  if (task.stage === "verification" && task.status !== "completed" && canWork) {
    actions.push({
      transition: "sendBack",
      label: "Send back",
      primary: false,
      confirm: "Send this task back to its annotator?",
    });
  }
  if (task.status === "completed" && manage) {
    actions.push({ transition: "reopen", label: "Reopen", primary: false });
  }
  return actions;
}

export function TaskHeader({
  detail,
  userId,
  onTransition,
}: {
  detail: TaskDetailResponse;
  userId: string;
  onTransition: (transition: Transition) => Promise<boolean>;
}) {
  const { task, project } = detail;
  const [busy, setBusy] = useState(false);

  async function run(action: Action): Promise<void> {
    if (action.confirm && !window.confirm(action.confirm)) return;
    setBusy(true);
    await onTransition(action.transition);
    setBusy(false);
  }

  return (
    <div className="task-head">
      <div>
        <Link href={`/projects/${project.id}`} className="small text-decoration-none">
          <i className="bi bi-arrow-left" aria-hidden="true" /> {project.name}
        </Link>
        <h2>{task.name}</h2>
      </div>
      <TaskStageBadges task={task} />
      <div className="task-head-people">
        <div>Annotator: {task.assignee?.name ?? "not assigned"}</div>
        <div>Reviewer: {task.reviewer?.name ?? "not assigned"}</div>
      </div>
      <div className="task-head-actions">
        {availableActions(detail, userId).map((action) => (
          <button
            key={action.transition}
            type="button"
            className={`btn btn-sm ${action.primary ? "btn-primary" : "btn-outline-secondary"}`}
            disabled={busy}
            onClick={() => void run(action)}
          >
            {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
