import type { Task } from "@bhashacheck/contracts";
import { verification } from "./taskProgress";
import { viewedUserId } from "./viewing";

const storageKey = (projectId: string) => `bhashacheck.lastTask.${projectId}`;

export function rememberTask(projectId: string, taskId: string): void {
  if (viewedUserId()) return;
  window.localStorage.setItem(storageKey(projectId), taskId);
}

function workerOf(task: Task): Task["assignee"] {
  return task.stage === "transcription" ? task.assignee : task.reviewer;
}

function isOpenFor(task: Task, userId: string, manage: boolean): boolean {
  return (
    task.status !== "completed" &&
    verification(task) !== "done" &&
    (manage || workerOf(task)?.id === userId)
  );
}

function awaitsWork(task: Task, userId: string, manage: boolean): boolean {
  const started = task.status === "assigned" || task.status === "in_progress";
  return started && (manage || workerOf(task)?.id === userId);
}

export function neighbourTasks(
  tasks: readonly Task[],
  taskId: string,
  { userId, manage }: { userId: string; manage: boolean },
): { previous?: Task; next?: Task; nextOpen?: Task } {
  const ordered = [...tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const at = ordered.findIndex((task) => task.id === taskId);
  if (at === -1) return {};
  const mine = (task: Task) =>
    manage || task.assignee?.id === userId || task.reviewer?.id === userId;
  const after = ordered.slice(at + 1);
  const before = ordered.slice(0, at);
  return {
    previous: before.findLast(mine),
    next: after.find(mine),
    nextOpen: [...after, ...before].find((task) => awaitsWork(task, userId, manage)),
  };
}

export function taskToContinue(
  tasks: readonly Task[],
  { projectId, userId, manage }: { projectId: string; userId: string; manage: boolean },
): Task | undefined {
  const last = window.localStorage.getItem(storageKey(projectId));
  const from = Math.max(
    0,
    tasks.findIndex((task) => task.id === last),
  );
  return [...tasks.slice(from), ...tasks.slice(0, from)].find((task) =>
    isOpenFor(task, userId, manage),
  );
}
