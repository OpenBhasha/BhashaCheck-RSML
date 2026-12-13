"use client";

import type { Member, MemberRole, Project, Task } from "@bhashacheck/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "@/components/forms";
import { LoadingScreen } from "@/components/navigation";
import { ShareTaskModal } from "@/components/shareTaskModal";
import { TaskInfoModal } from "@/components/taskInfoModal";
import { TaskStageBadges } from "@/components/taskStatus";
import { useToast } from "@/components/toasts";
import type { ApiClient } from "@/lib/api/client";
import { useApi } from "@/lib/api/context";
import { tasksApi } from "@/lib/api/endpoints";
import { taskToContinue } from "@/lib/continueTask";
import { formatDuration } from "@/lib/format";
import { queryKeys, useProject, useProjectMembers, useProjectTasks } from "@/lib/queries";
import {
  applyTaskView,
  isFiltered,
  readTaskView,
  SCORE_COLUMNS,
  TASK_SORTS,
  taskViewQuery,
  type TaskView,
} from "@/lib/taskList";
import { useSession } from "@/lib/session";
import { percent, VERIFICATION_LABELS, verification, werText } from "@/lib/taskProgress";
import { taskTitle } from "@/lib/taskText";
import { ProjectProgress } from "./projectProgress";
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

type TableProps = {
  tasks: Task[];
  view: TaskView;
  onSort: (patch: Pick<TaskView, "sort" | "descending">) => void;
  onInfo: (task: Task) => void;
};

function SortHeader({
  label,
  sort,
  view,
  onSort,
}: Pick<TableProps, "view" | "onSort"> & { label: string; sort: string }) {
  const active = view.sort === sort;
  const order = view.descending ? "descending" : "ascending";
  return (
    <th aria-sort={active ? order : "none"}>
      <button
        type="button"
        className="sort-header"
        onClick={() => onSort({ sort, descending: active && !view.descending })}
      >
        {label}
        {active ? (
          <i className={view.descending ? "bi bi-arrow-down" : "bi bi-arrow-up"} aria-hidden />
        ) : null}
      </button>
    </th>
  );
}

function scoreColumns(tasks: readonly Task[]) {
  return SCORE_COLUMNS.filter(({ key }) => tasks.some((task) => task.scores[key]));
}

function hasWer(tasks: readonly Task[]): boolean {
  return tasks.some((task) => task.progress.segmentWer !== null);
}

function TaskHeadings({ tasks, view, onSort }: Pick<TableProps, "tasks" | "view" | "onSort">) {
  return (
    <>
      <SortHeader label="Task" sort="title" view={view} onSort={onSort} />
      <SortHeader label="Duration" sort="duration" view={view} onSort={onSort} />
      <SortHeader label="Speakers" sort="speakers" view={view} onSort={onSort} />
      <SortHeader label="Verified" sort="verified" view={view} onSort={onSort} />
      <SortHeader label="Words" sort="words" view={view} onSort={onSort} />
      {hasWer(tasks) ? (
        <>
          <SortHeader label="Avg. Segment WER" sort="wer" view={view} onSort={onSort} />
          <SortHeader label="Avg. Minute WER" sort="minuteWer" view={view} onSort={onSort} />
        </>
      ) : null}
      {scoreColumns(tasks).map(({ key, label }) => (
        <SortHeader key={key} label={label} sort={`${key}.mean`} view={view} onSort={onSort} />
      ))}
      <SortHeader label="Stage" sort="status" view={view} onSort={onSort} />
    </>
  );
}

function TaskName({ task, sort, fallback }: { task: Task; sort: string; fallback?: string }) {
  const subtitle = task.metadata.title ? task.name : fallback;
  const inColumn = SCORE_COLUMNS.some(({ key }) => sort === `${key}.mean`);
  const score = inColumn ? undefined : TASK_SORTS[sort]?.value?.(task);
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

function VerifiedCell({ task }: { task: Task }) {
  const { verified, segments, flagged, verifiedMs, segmentMs } = task.progress;
  const state = VERIFICATION_LABELS[verification(task)];
  return (
    <td className="verified-cell" title={state}>
      <div className="progress-track" aria-hidden="true">
        <span style={{ width: percent(verifiedMs, segmentMs) }} />
      </div>
      <div className="small muted">
        {percent(verifiedMs, segmentMs)} · {verified}/{segments}
        {flagged ? (
          <span title={`${flagged} flagged`}>
            {" "}
            · <i className="bi bi-flag" aria-label="flagged" /> {flagged}
          </span>
        ) : null}
      </div>
    </td>
  );
}

function TaskCells({
  task,
  tasks,
  sort,
  fallback,
}: {
  task: Task;
  tasks: readonly Task[];
  sort: string;
  fallback?: string;
}) {
  return (
    <>
      <td className="task-name-cell">
        <TaskName task={task} sort={sort} fallback={fallback} />
      </td>
      <td className="small">{formatDuration(task.audio.durationMs)}</td>
      <td className="small">{task.progress.speakers}</td>
      <VerifiedCell task={task} />
      <td className="small">{task.progress.words.toLocaleString()}</td>
      {hasWer(tasks) ? (
        <>
          <td className="small">{werText(task.progress.segmentWer)}</td>
          <td className="small">{werText(task.progress.minuteWer)}</td>
        </>
      ) : null}
      {scoreColumns(tasks).map(({ key }) => (
        <td key={key} className="small">
          {task.scores[key]?.mean.toFixed(3) ?? "—"}
        </td>
      ))}
      <td>
        <TaskStageBadges task={task} />
      </td>
    </>
  );
}

function ManagedTaskTable({
  project,
  tasks,
  view,
  onSort,
  onInfo,
}: TableProps & { project: Project }) {
  const [shareId, setShareId] = useState<string | null>(null);
  const shared = tasks.find((task) => task.id === shareId);
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const members = useProjectMembers(project.id);
  const withRole = (role: MemberRole) =>
    (members.data?.members ?? []).filter((member) => member.roles.includes(role));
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
            <TaskHeadings tasks={tasks} view={view} onSort={onSort} />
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
                <TaskCells
                  task={task}
                  tasks={tasks}
                  sort={view.sort}
                  fallback={task.audio.originalName}
                />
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
                    <button
                      type="button"
                      className="icon-btn"
                      title="Share for viewing"
                      aria-label={`Share ${taskTitle(task)}`}
                      onClick={() => setShareId(task.id)}
                    >
                      <i className="bi bi-person-plus" />
                    </button>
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
      {shared ? <ShareTaskModal task={shared} onClose={() => setShareId(null)} /> : null}
    </div>
  );
}

function AssignedTaskTable({
  tasks,
  view,
  onSort,
  onInfo,
  userId,
}: TableProps & { userId: string | undefined }) {
  return (
    <div className="panel-table">
      <table className="table">
        <thead>
          <tr>
            <TaskHeadings tasks={tasks} view={view} onSort={onSort} />
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <TaskCells task={task} tasks={tasks} sort={view.sort} />
              <td>
                <div className="row-actions">
                  <InfoButton task={task} onInfo={onInfo} />
                  {task.assignee?.id === userId || task.reviewer?.id === userId ? (
                    <Link href={`/tasks/${task.id}`} className="btn btn-sm btn-primary">
                      Open
                    </Link>
                  ) : (
                    <Link
                      href={`/tasks/${task.id}`}
                      className="btn btn-sm btn-outline-secondary text-nowrap"
                    >
                      View only
                    </Link>
                  )}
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
  const { session } = useSession();
  const userId = session.status === "signedIn" ? session.user.id : undefined;
  const next = userId
    ? taskToContinue(tasks, { projectId: project.id, userId, manage })
    : undefined;
  const shown = applyTaskView(tasks, view);
  const show = (next: TaskView) => {
    setView(next);
    const query = taskViewQuery(next);
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  };

  const onSort = (patch: Pick<TaskView, "sort" | "descending">) => show({ ...view, ...patch });
  const table = { tasks: shown, view, onSort, onInfo };

  return (
    <>
      <ProjectProgress tasks={tasks} next={next} />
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
        <ManagedTaskTable project={project} {...table} />
      ) : (
        <AssignedTaskTable {...table} userId={userId} />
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
