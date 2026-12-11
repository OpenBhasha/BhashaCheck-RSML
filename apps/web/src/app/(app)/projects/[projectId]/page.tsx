"use client";

import type { Member, MemberRole, Project, Task } from "@bhashacheck/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { TaskInfoModal } from "@/components/taskInfoModal";
import { TaskStageBadges } from "@/components/taskStatus";
import { useToast } from "@/components/toasts";
import type { ApiClient } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { formatDuration } from "@/lib/format";
import { queryKeys, useProject, useProjectMembers, useProjectTasks } from "@/lib/queries";
import {
  applyTaskView,
  isFiltered,
  readTaskView,
  TASK_SORTS,
  taskViewQuery,
  type TaskView,
} from "@/lib/taskList";
import { taskTitle } from "@/lib/taskText";
import { TaskToolbar } from "./taskToolbar";
import { UploadPanel } from "./uploadPanel";

type TaskAction =
  | { kind: "assign"; userId: string | null }
  | { kind: "assignReviewer"; userId: string | null }
  | { kind: "reopen" }
  | { kind: "delete" };

function runTaskAction(api: ApiClient, task: Task, action: TaskAction): Promise<unknown> {
  switch (action.kind) {
    case "assign":
      return tasksApi.assign(api, task.id, action.userId);
    case "assignReviewer":
      return tasksApi.assignReviewer(api, task.id, action.userId);
    case "reopen":
      return tasksApi.reopen(api, task.id);
    case "delete":
      return tasksApi.remove(api, task.id);
  }
}

function PersonSelect({
  label,
  person,
  people,
  locked,
  disabled,
  onChange,
}: {
  label: string;
  person: Task["assignee"];
  people: Member[];
  locked: boolean;
  disabled: boolean;
  onChange: (userId: string | null) => void;
}) {
  if (locked) return <span className="small">{person?.name ?? "—"}</span>;
  return (
    <select
      className="form-select form-select-sm"
      aria-label={label}
      value={person?.id ?? ""}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">Unassigned</option>
      {people.map((member) => (
        <option key={member.user.id} value={member.user.id}>
          {member.user.name}
        </option>
      ))}
    </select>
  );
}

type TableProps = { tasks: Task[]; sort: string; onInfo: (task: Task) => void };

function TaskName({ task, sort, fallback }: { task: Task; sort: string; fallback?: string }) {
  const subtitle = task.metadata.title ? task.name : fallback;
  const score = TASK_SORTS[sort]?.value?.(task);
  return (
    <>
      <Link href={`/tasks/${task.id}`} className="fw-semibold text-decoration-none">
        {taskTitle(task)}
      </Link>
      {subtitle ? <div className="small muted">{subtitle}</div> : null}
      {score === undefined ? null : (
        <div className="small muted">
          {TASK_SORTS[sort]?.label}: {score}
        </div>
      )}
    </>
  );
}

function InfoButton({ task, onInfo }: { task: Task; onInfo: (task: Task) => void }) {
  return (
    <button
      type="button"
      className="icon-btn"
      title="Details"
      aria-label={`Details of ${taskTitle(task)}`}
      onClick={() => onInfo(task)}
    >
      <i className="bi bi-info-circle" />
    </button>
  );
}

function ManagedTaskTable({ project, tasks, sort, onInfo }: TableProps & { project: Project }) {
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const members = useProjectMembers(project.id);
  const withRole = (role: MemberRole) =>
    (members.data?.members ?? []).filter((member) => member.role === role);
  const annotators = withRole("annotator");
  const reviewers = withRole("reviewer");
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
            <th>Stage</th>
            <th>Annotator</th>
            <th>Reviewer</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const busy = mutation.isPending && mutation.variables.task.id === task.id;
            return (
              <tr key={task.id}>
                <td>
                  <TaskName task={task} sort={sort} fallback={task.audio.originalName} />
                </td>
                <td className="small">{formatDuration(task.audio.durationMs)}</td>
                <td>
                  <TaskStageBadges task={task} />
                </td>
                <td>
                  <PersonSelect
                    label={`Annotator for ${task.name}`}
                    person={task.assignee}
                    people={annotators}
                    locked={task.stage !== "transcription"}
                    disabled={busy}
                    onChange={(userId) =>
                      mutation.mutate({ task, action: { kind: "assign", userId } })
                    }
                  />
                </td>
                <td>
                  <PersonSelect
                    label={`Reviewer for ${task.name}`}
                    person={task.reviewer}
                    people={reviewers}
                    locked={task.status === "completed"}
                    disabled={busy}
                    onChange={(userId) =>
                      mutation.mutate({ task, action: { kind: "assignReviewer", userId } })
                    }
                  />
                </td>
                <td>
                  <div className="row-actions">
                    <InfoButton task={task} onInfo={onInfo} />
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

function AssignedTaskTable({ tasks, sort, onInfo }: TableProps) {
  return (
    <div className="panel-table">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Length</th>
            <th>Stage</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td>
                <TaskName task={task} sort={sort} />
              </td>
              <td className="small">{formatDuration(task.audio.durationMs)}</td>
              <td>
                <TaskStageBadges task={task} />
              </td>
              <td>
                <div className="row-actions">
                  <InfoButton task={task} onInfo={onInfo} />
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

function TaskList({ project, tasks }: { project: Project; tasks: Task[] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [view, setView] = useState(() => readTaskView(params));
  const [infoId, setInfoId] = useState<string | null>(null);
  const info = tasks.find((task) => task.id === infoId);
  const onInfo = (task: Task) => setInfoId(task.id);
  const manage = project.access === "manage";
  const shown = applyTaskView(tasks, view);
  const show = (next: TaskView) => {
    setView(next);
    const query = taskViewQuery(next);
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  };

  return (
    <>
      <TaskToolbar
        tasks={tasks}
        view={view}
        manage={manage}
        onChange={(patch) => show({ ...view, ...patch })}
      />
      {isFiltered(view) ? (
        <p className="small muted" role="status">
          Showing {shown.length} of {tasks.length} tasks.{" "}
          <button
            type="button"
            className="btn btn-link btn-sm p-0 align-baseline"
            onClick={() =>
              show({
                ...readTaskView(new URLSearchParams()),
                sort: view.sort,
                descending: view.descending,
              })
            }
          >
            Clear filters
          </button>
        </p>
      ) : null}
      {shown.length === 0 ? (
        <div className="panel empty-state">No tasks match these filters.</div>
      ) : manage ? (
        <ManagedTaskTable project={project} tasks={shown} sort={view.sort} onInfo={onInfo} />
      ) : (
        <AssignedTaskTable tasks={shown} sort={view.sort} onInfo={onInfo} />
      )}
      {info ? <TaskInfoModal task={info} onClose={() => setInfoId(null)} /> : null}
    </>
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
      ) : (
        <TaskList project={project.data.project} tasks={list} />
      )}
    </>
  );
}
