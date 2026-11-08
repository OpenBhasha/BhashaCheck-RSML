"use client";

import type { TaskDetailResponse } from "@bhashacheck/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { TaskStatusBadge } from "@/components/taskStatus";
import { useToast } from "@/components/toasts";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { formatBytes, formatDuration } from "@/lib/format";
import { queryKeys, useTask } from "@/lib/queries";
import { useSession } from "@/lib/session";

type Transition = "start" | "submit" | "reopen";

const TRANSITION_MESSAGES: Record<Transition, string> = {
  start: "Task started.",
  submit: "Task submitted. Thank you!",
  reopen: "Task reopened for the annotator.",
};

function TaskActions({ detail }: { detail: TaskDetailResponse }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { session } = useSession();
  const { task, project } = detail;
  const isAssignee = session.status === "signedIn" && task.assignee?.id === session.user.id;
  const manage = project.access === "manage";

  const mutation = useMutation({
    mutationFn: (transition: Transition) => tasksApi[transition](api, task.id),
    onSuccess: async (_result, transition) => {
      toast(TRANSITION_MESSAGES[transition], "success");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.task(task.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) }),
      ]);
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  const canWork = isAssignee || manage;
  return (
    <div className="d-flex gap-2">
      {task.status === "assigned" && canWork ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate("start")}
        >
          Start task
        </button>
      ) : null}
      {task.status === "in_progress" && canWork ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={mutation.isPending}
          onClick={() => {
            if (
              window.confirm("Submit this task? It becomes read-only until an admin reopens it.")
            ) {
              mutation.mutate("submit");
            }
          }}
        >
          Submit task
        </button>
      ) : null}
      {task.status === "completed" && manage ? (
        <button
          type="button"
          className="btn btn-outline-secondary"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate("reopen")}
        >
          Reopen
        </button>
      ) : null}
    </div>
  );
}

export default function TaskPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const query = useTask(taskId);

  if (query.isPending) return <LoadingScreen label="Loading task…" />;
  if (query.isError) {
    return (
      <div className="page">
        <div className="alert alert-danger">{errorMessage(query.error)}</div>
      </div>
    );
  }

  const { task, project, audio } = query.data;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Link href={`/projects/${project.id}`} className="small text-decoration-none">
            <i className="bi bi-arrow-left" aria-hidden="true" /> {project.name}
          </Link>
          <h2>{task.name}</h2>
          <p>
            <TaskStatusBadge status={task.status} />
            <span className="ms-2">
              {task.assignee ? `Assigned to ${task.assignee.name}` : "Not assigned yet"}
            </span>
          </p>
        </div>
        <TaskActions detail={query.data} />
      </div>
      <div className="panel">
        <h3>Recording</h3>
        <audio className="task-audio" controls preload="metadata" src={audio.url}>
          <track kind="captions" />
        </audio>
        <div className="small muted mt-2">
          {task.audio.originalName} · {formatDuration(task.audio.durationMs)} ·{" "}
          {formatBytes(task.audio.sizeBytes)}
        </div>
      </div>
      <div className="panel empty-state">
        <i className="bi bi-soundwave" aria-hidden="true" />
        The annotation editor (waveform, segments, RSML) arrives in the next release.
      </div>
    </div>
  );
}
