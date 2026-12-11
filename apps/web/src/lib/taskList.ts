import type { Task } from "@bhashacheck/contracts";
import { SCORE_LABELS } from "./taskText";

export const NOBODY = "none";

export const LENGTH_FILTERS = {
  short: { label: "Under 15 min", minMs: 0, maxMs: 15 * 60_000 },
  medium: { label: "15–60 min", minMs: 15 * 60_000, maxMs: 60 * 60_000 },
  long: { label: "Over 60 min", minMs: 60 * 60_000, maxMs: Infinity },
} as const;

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export const METADATA_FILTERS = [
  { key: "language", label: "Language", all: "All languages" },
  { key: "locale", label: "Locale", all: "All locales" },
  { key: "channel", label: "Channel", all: "All channels" },
  { key: "speech_style", label: "Speech style", all: "All speech styles" },
  { key: "code_mixing", label: "Code mixing", all: "Any code mixing" },
  { key: "audio_quality", label: "Audio quality", all: "Any audio quality" },
  { key: "listed_speaker_count", label: "Speakers", all: "Any speaker count" },
] as const;

function numberIn(task: Task, key: string): number {
  return Number.parseFloat(task.metadata[key] ?? "");
}

function byNumber(label: string, key: string) {
  return {
    label,
    has: (task: Task) => Number.isFinite(numberIn(task, key)),
    compare: (a: Task, b: Task) => numberIn(a, key) - numberIn(b, key),
  };
}

const STATS = ["mean", "min", "max"] as const;

type TaskSort = {
  label: string;
  has: (task: Task) => boolean;
  compare: (a: Task, b: Task) => number;
  value?: (task: Task) => number | undefined;
};

const scoreSorts: Record<string, TaskSort> = Object.fromEntries(
  Object.entries(SCORE_LABELS).flatMap(([key, label]) =>
    STATS.map((stat) => {
      const value = (task: Task) => task.scores[key]?.[stat];
      const sort: TaskSort = {
        label: `${label} (${stat})`,
        has: (task) => value(task) !== undefined,
        compare: (a, b) => (value(a) ?? 0) - (value(b) ?? 0),
        value,
      };
      return [`${key}.${stat}`, sort];
    }),
  ),
);

const always = () => true;

const STATUS_ORDER: Record<Task["status"], number> = {
  unassigned: 0,
  assigned: 1,
  in_progress: 2,
  completed: 3,
};

export const TASK_SORTS: Record<string, TaskSort> = {
  created: {
    label: "Date added",
    has: always,
    compare: (a: Task, b: Task) => byText(a.createdAt, b.createdAt),
  },
  updated: {
    label: "Last updated",
    has: always,
    compare: (a: Task, b: Task) => byText(a.updatedAt, b.updatedAt),
  },
  name: { label: "Name", has: always, compare: (a: Task, b: Task) => byText(a.name, b.name) },
  title: {
    label: "Title",
    has: (task: Task) => Boolean(task.metadata.title),
    compare: (a: Task, b: Task) => byText(a.metadata.title ?? "", b.metadata.title ?? ""),
  },
  length: {
    label: "Length",
    has: always,
    compare: (a: Task, b: Task) => a.audio.durationMs - b.audio.durationMs,
  },
  status: {
    label: "Progress",
    has: always,
    compare: (a: Task, b: Task) =>
      byText(a.stage, b.stage) || STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
  },
  speakers: byNumber("Speakers", "listed_speaker_count"),
  segments: byNumber("Segments", "segments"),
  speechRatio: byNumber("Speech ratio", "speech_ratio"),
  ...scoreSorts,
};

export type TaskView = {
  search: string;
  stage: string;
  status: string;
  length: string;
  annotator: string;
  reviewer: string;
  metadata: Record<string, string>;
  sort: string;
  descending: boolean;
};

export function readTaskView(params: URLSearchParams): TaskView {
  const sort = params.get("sort") ?? "";
  return {
    search: params.get("search") ?? "",
    stage: params.get("stage") ?? "",
    status: params.get("status") ?? "",
    length: params.get("length") ?? "",
    annotator: params.get("annotator") ?? "",
    reviewer: params.get("reviewer") ?? "",
    metadata: Object.fromEntries(
      METADATA_FILTERS.map(({ key }) => [key, params.get(`meta.${key}`) ?? ""]),
    ),
    sort: Object.hasOwn(TASK_SORTS, sort) ? sort : "created",
    descending: params.get("order") === "desc",
  };
}

export function taskViewQuery(view: TaskView): string {
  const { sort, descending, metadata, ...filters } = view;
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  for (const [key, value] of Object.entries(metadata)) {
    if (value) params.set(`meta.${key}`, value);
  }
  if (sort !== "created") params.set("sort", sort);
  if (descending) params.set("order", "desc");
  return params.toString();
}

export function isFiltered(view: TaskView): boolean {
  const { search, stage, status, length, annotator, reviewer, metadata } = view;
  return [search, stage, status, length, annotator, reviewer, ...Object.values(metadata)].some(
    Boolean,
  );
}

function matchesPerson(person: Task["assignee"], wanted: string): boolean {
  if (!wanted) return true;
  return wanted === NOBODY ? person === null : person?.id === wanted;
}

function matchesLength(ms: number, wanted: string): boolean {
  const range = Object.entries(LENGTH_FILTERS).find(([key]) => key === wanted)?.[1];
  return !range || (ms >= range.minMs && ms < range.maxMs);
}

function matches(task: Task, view: TaskView): boolean {
  const search = view.search.trim().toLowerCase();
  const text = `${task.name} ${task.audio.originalName} ${task.metadata.title ?? ""}`.toLowerCase();
  return (
    text.includes(search) &&
    (!view.stage || task.stage === view.stage) &&
    (!view.status || task.status === view.status) &&
    matchesLength(task.audio.durationMs, view.length) &&
    matchesPerson(task.assignee, view.annotator) &&
    matchesPerson(task.reviewer, view.reviewer) &&
    Object.entries(view.metadata).every(([key, value]) => !value || task.metadata[key] === value)
  );
}

export function metadataValues(tasks: readonly Task[], key: string): string[] {
  const found = tasks.flatMap((task) => task.metadata[key] ?? []);
  const narrows = new Set(found).size > 1 || (found.length > 0 && found.length < tasks.length);
  return narrows ? [...new Set(found)].sort(byText) : [];
}

export function applyTaskView(tasks: readonly Task[], view: TaskView): Task[] {
  const sort = TASK_SORTS[view.sort];
  if (!sort) return tasks.filter((task) => matches(task, view));
  const { compare, has } = sort;
  const direction = view.descending ? -1 : 1;
  return tasks
    .filter((task) => matches(task, view))
    .sort((a, b) => Number(!has(a)) - Number(!has(b)) || direction * compare(a, b));
}
