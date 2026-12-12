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

export function taskToContinue(
  tasks: readonly Task[],
  { projectId, userId, manage }: { projectId: string; userId: string; manage: boolean },
): Task | undefined {
  const last = window.localStorage.getItem(storageKey(projectId));
  const from = Math.max(
    0,
    tasks.findIndex((task) => task.id === last),
  );
  return [...tasks.slice(from), ...tasks.slice(0, from)].find(
    (task) =>
      task.status !== "completed" &&
      verification(task) !== "done" &&
      (manage || workerOf(task)?.id === userId),
  );
}
