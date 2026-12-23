import type { TaskDetailResponse } from "@bhashacheck/contracts";
import Link from "next/link";
import { useState } from "react";
import { ShareTaskModal } from "@/components/shareTaskModal";
import { TaskStageBadges } from "@/components/taskStatus";
import { taskTitle } from "@/lib/taskText";
import { CommitModal, type CommitPrompt } from "./commitModal";
import type { Transition } from "./useEditorActions";

export type TaskNav = {
  previousId: string | undefined;
  nextId: string | undefined;
  onOpen: (taskId: string) => void;
  onSaveAndNext: (() => void) | undefined;
};

function TaskNavButtons({ nav }: { nav: TaskNav }) {
  const { previousId, nextId, onOpen, onSaveAndNext } = nav;
  return (
    <>
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        title="Previous task"
        disabled={!previousId}
        onClick={() => previousId && onOpen(previousId)}
      >
        <i className="bi bi-chevron-left" aria-hidden="true" /> Prev
      </button>
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        title="Next task"
        disabled={!nextId}
        onClick={() => nextId && onOpen(nextId)}
      >
        Next <i className="bi bi-chevron-right" aria-hidden="true" />
      </button>
      {onSaveAndNext ? (
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          title="Once every segment is checked, submit this task and open your next one"
          onClick={onSaveAndNext}
        >
          Save &amp; next
        </button>
      ) : null}
    </>
  );
}

type Action = { transition: Transition; label: string; primary: boolean; commit?: CommitPrompt };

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
            commit: {
              title: "Submit for verification",
              question: "Submit this transcription for verification? You won't be able to edit it.",
              confirmLabel: "Submit",
            },
          }
        : {
            transition: "submit",
            label: "Approve",
            primary: true,
            commit: {
              title: "Approve",
              question: "Approve this task? It becomes read-only until an admin reopens it.",
              confirmLabel: "Approve",
            },
          },
    );
  }
  if (task.stage === "verification" && task.status !== "completed" && canWork) {
    actions.push({
      transition: "sendBack",
      label: "Send back",
      primary: false,
      commit: {
        title: "Send back",
        question: "Send this task back to its annotator? Say what needs fixing.",
        confirmLabel: "Send back",
      },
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
  nav,
  onTransition,
  onOpenHistory,
  onOpenInfo,
  onJumpToLatest,
  onOpenSettings,
}: {
  detail: TaskDetailResponse;
  userId: string;
  nav: TaskNav | null;
  onTransition: (transition: Transition, message?: string) => Promise<boolean>;
  onOpenHistory: () => void;
  onOpenInfo: () => void;
  onJumpToLatest: () => void;
  onOpenSettings: () => void;
}) {
  const { task, project } = detail;
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const [sharing, setSharing] = useState(false);

  async function run(action: Action, message?: string): Promise<void> {
    setPending(null);
    setBusy(true);
    await onTransition(action.transition, message);
    setBusy(false);
  }

  function choose(action: Action): void {
    if (action.commit) setPending(action);
    else void run(action);
  }

  return (
    <div className="task-head">
      <div className="task-head-title">
        <h2 title={taskTitle(task)}>{taskTitle(task)}</h2>
        <div className="task-head-name">
          <Link href={`/projects/${project.id}`} className="text-decoration-none">
            <i className="bi bi-arrow-left" aria-hidden="true" /> {project.name}
          </Link>
          {task.metadata.title ? ` · ${task.name}` : ""}
        </div>
      </div>
      <TaskStageBadges task={task} />
      {project.access === "view" ? <span className="status-badge">View only</span> : null}
      <div className="task-head-people">
        <div>Annotator: {task.assignee?.name ?? "not assigned"}</div>
        <div>Reviewer: {task.reviewer?.name ?? "not assigned"}</div>
      </div>
      <div className="task-head-actions">
        {nav ? <TaskNavButtons nav={nav} /> : null}
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          title="Everything about this task, including its metadata"
          onClick={onOpenInfo}
        >
          <i className="bi bi-info-circle" aria-hidden="true" /> Info
        </button>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          title="Every saved version of this task's transcript"
          onClick={onOpenHistory}
        >
          <i className="bi bi-clock-history" aria-hidden="true" /> History
        </button>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          title="Jump to the latest segment"
          aria-label="Jump to latest"
          onClick={onJumpToLatest}
        >
          <i className="bi bi-skip-end" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          title="Settings"
          aria-label="Settings"
          onClick={onOpenSettings}
        >
          <i className="bi bi-gear" aria-hidden="true" />
        </button>
        {project.access === "manage" ? (
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            title="Share this task for viewing"
            onClick={() => setSharing(true)}
          >
            <i className="bi bi-person-plus" aria-hidden="true" /> Share
          </button>
        ) : null}
        {availableActions(detail, userId)
          .filter((action) => !nav || action.transition !== "submit")
          .map((action) => (
            <button
              key={action.transition}
              type="button"
              className={`btn btn-sm ${action.primary ? "btn-primary" : "btn-outline-secondary"}`}
              disabled={busy}
              onClick={() => choose(action)}
            >
              {action.label}
            </button>
          ))}
      </div>
      {sharing ? <ShareTaskModal task={task} onClose={() => setSharing(false)} /> : null}
      {pending?.commit ? (
        <CommitModal
          prompt={pending.commit}
          onConfirm={(message) => void run(pending, message)}
          onClose={() => setPending(null)}
        />
      ) : null}
    </div>
  );
}
