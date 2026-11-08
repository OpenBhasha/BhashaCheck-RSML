"use client";

import type { Member, Project, Task } from "@bhashacheck/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { TaskStatusBadge } from "@/components/taskStatus";
import { useToast } from "@/components/toasts";
import type { ApiClient } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { formatDuration } from "@/lib/format";
import { queryKeys, useProject, useProjectMembers, useProjectTasks } from "@/lib/queries";
import { UploadPanel } from "./uploadPanel";

type TaskAction =
  { kind: "assign"; userId: string | null } | { kind: "reopen" } | { kind: "delete" };

function runTaskAction(api: ApiClient, task: Task, action: TaskAction): Promise<unknown> {
  switch (action.kind) {
    case "assign":
      return tasksApi.assign(api, task.id, action.userId);
    case "reopen":
      return tasksApi.reopen(api, task.id);
    case "delete":
      return tasksApi.remove(api, task.id);
  }
}

function AssigneeSelect({
  task,
  annotators,
  disabled,
  onChange,
}: {
  task: Task;
  annotators: Member[];
  disabled: boolean;
  onChange: (userId: string | null) => void;
}) {
  if (task.status === "completed") return <span>{task.assignee?.name ?? "—"}</span>;
  return (
    <select
      className="form-select form-select-sm"
      aria-label={`Assignee for ${task.name}`}
      value={task.assignee?.id ?? ""}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">Unassigned</option>
      {annotators.map((member) => (
        <option key={member.user.id} value={member.user.id}>
          {member.user.name}
        </option>
      ))}
    </select>
  );
}

function ManagedTaskTable({ project, tasks }: { project: Project; tasks: Task[] }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const members = useProjectMembers(project.id);
  const annotators = (members.data?.members ?? []).filter(
    (member) => member.user.role === "annotator",
  );
  const mutation = useMutation({
    mutationFn: ({ task, action }: { task: Task; action: TaskAction }) =>
      runTaskAction(api, task, action),
    onSuccess: async (_result, { task, action }) => {
      if (action.kind === "delete") toast(`Deleted “${task.name}”.`, "success");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectTasks(project.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) }),
      ]);
    },
    onError: (error) => toast(errorMessage(error), "error"),
  });

  return (
    <div className="panel-table">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Length</th>
            <th>Status</th>
            <th>Assignee</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const busy = mutation.isPending && mutation.variables.task.id === task.id;
            return (
              <tr key={task.id}>
                <td>
                  <Link href={`/tasks/${task.id}`} className="fw-semibold text-decoration-none">
                    {task.name}
                  </Link>
                  <div className="small muted">{task.audio.originalName}</div>
                </td>
                <td className="small">{formatDuration(task.audio.durationMs)}</td>
                <td>
                  <TaskStatusBadge status={task.status} />
                </td>
                <td>
                  <AssigneeSelect
                    task={task}
                    annotators={annotators}
                    disabled={busy}
                    onChange={(userId) =>
                      mutation.mutate({ task, action: { kind: "assign", userId } })
                    }
                  />
                </td>
                <td>
                  <div className="row-actions">
                    {task.status === "completed" ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        disabled={busy}
                        onClick={() => mutation.mutate({ task, action: { kind: "reopen" } })}
                      >
                        Reopen
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="icon-btn"
                      title="Delete task"
                      aria-label={`Delete ${task.name}`}
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete “${task.name}” and its audio? This can't be undone.`,
                          )
                        ) {
                          mutation.mutate({ task, action: { kind: "delete" } });
                        }
                      }}
                    >
                      <i className="bi bi-trash" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AssignedTaskTable({ tasks }: { tasks: Task[] }) {
  return (
    <div className="panel-table">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Length</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td className="fw-semibold">{task.name}</td>
              <td className="small">{formatDuration(task.audio.durationMs)}</td>
              <td>
                <TaskStatusBadge status={task.status} />
              </td>
              <td>
                <div className="row-actions">
                  <Link href={`/tasks/${task.id}`} className="btn btn-sm btn-primary">
                    Open
                  </Link>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ProjectTasksPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const project = useProject(projectId);
  const tasks = useProjectTasks(projectId);

  if (!project.data || tasks.isPending) return <LoadingScreen label="Loading tasks…" />;
  if (tasks.isError) return <div className="alert alert-danger">{errorMessage(tasks.error)}</div>;

  const manage = project.data.project.access === "manage";
  const list = tasks.data.tasks;

  return (
    <>
      {manage ? <UploadPanel projectId={projectId} /> : null}
      {list.length === 0 ? (
        <div className="panel empty-state">
          <i className="bi bi-music-note-list" aria-hidden="true" />
          {manage
            ? "No tasks yet. Upload recordings above; each one becomes a task."
            : "Nothing is assigned to you in this project yet."}
        </div>
      ) : manage ? (
        <ManagedTaskTable project={project.data.project} tasks={list} />
      ) : (
        <AssignedTaskTable tasks={list} />
      )}
    </>
  );
}
