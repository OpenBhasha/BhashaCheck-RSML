import type { Task } from "@bhashacheck/contracts";
import { share, verification, VERIFICATION_LABELS } from "./taskProgress";
import { SCORE_LABELS } from "./taskText";

export const NOBODY = "none";

const minutes = (count: number) => count * 60_000;

export const DURATION_FILTERS = {
  under5: { label: "Under 5 min", min: 0, max: minutes(5) },
  to15: { label: "5–15 min", min: minutes(5), max: minutes(15) },
  to30: { label: "15–30 min", min: minutes(15), max: minutes(30) },
  to45: { label: "30–45 min", min: minutes(30), max: minutes(45) },
  to60: { label: "45–60 min", min: minutes(45), max: minutes(60) },
  to90: { label: "60–90 min", min: minutes(60), max: minutes(90) },
  over90: { label: "Over 90 min", min: minutes(90), max: Infinity },
} as const;

export const CONFIDENCE_FILTERS = {
  under80: { label: "below 0.80", min: 0, max: 0.8 },
  to85: { label: "0.80–0.85", min: 0.8, max: 0.85 },
  to90: { label: "0.85–0.90", min: 0.85, max: 0.9 },
  to95: { label: "0.90–0.95", min: 0.9, max: 0.95 },
  over95: { label: "0.95 and above", min: 0.95, max: Infinity },
} as const;

export const SCORE_COLUMNS = [
  { key: "asr_conf", label: "ASR" },
  { key: "vad_conf", label: "VAD" },
  { key: "model_agreement", label: "Agreement" },
] as const;

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export const METADATA_FILTERS = [
  { key: "language", label: "Language", all: "All languages" },
  { key: "locale", label: "Locale", all: "All locales" },
  { key: "channel", label: "Channel", all: "All channels" },
  { key: "speech_style", label: "Speech style", all: "All speech styles" },
  { key: "code_mixing", label: "Code mixing", all: "Any code mixing" },
  { key: "audio_quality", label: "Audio quality", all: "Any audio quality" },
] as const;

type ProgressFilter = {
  label: string;
  all: string;
  options: Record<string, string>;
  of: (task: Task) => string;
};

export const PROGRESS_FILTERS: Record<string, ProgressFilter> = {
  verification: {
    label: "Verification",
    all: "Any verification",
    options: VERIFICATION_LABELS,
    of: verification,
  },
  transcript: {
    label: "Transcript",
    all: "Any transcript",
    options: { full: "Fully transcribed", partial: "Partly transcribed", none: "Empty" },
    of: ({ progress }) => {
      if (progress.transcribed === 0) return "none";
      return progress.transcribed === progress.segments ? "full" : "partial";
    },
  },
  speakers: {
    label: "Speakers",
    all: "Any speaker count",
    options: { one: "One speaker", many: "Several speakers" },
    of: ({ progress }) => (progress.speakers > 1 ? "many" : progress.speakers ? "one" : ""),
  },
  flags: {
    label: "Flags",
    all: "Flagged or not",
    options: { flagged: "With flags", clear: "No flags" },
    of: ({ progress }) => (progress.flagged ? "flagged" : "clear"),
  },
};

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

function byProgress(label: string, value: (task: Task) => number): TaskSort {
  return { label, has: () => true, compare: (a, b) => value(a) - value(b) };
}

function byWer(label: string, key: "segmentWer" | "minuteWer"): TaskSort {
  return {
    label,
    has: (task) => task.progress[key] !== null,
    compare: (a, b) => (a.progress[key] ?? 0) - (b.progress[key] ?? 0),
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
  duration: {
    label: "Duration",
    has: always,
    compare: (a: Task, b: Task) => a.audio.durationMs - b.audio.durationMs,
  },
  status: {
    label: "Progress",
    has: always,
    compare: (a: Task, b: Task) =>
      byText(a.stage, b.stage) || STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
  },
  speakers: byProgress("Speakers", (task) => task.progress.speakers),
  segments: byProgress("Segments", (task) => task.progress.segments),
  verified: byProgress("Verified", (task) =>
    share(task.progress.verifiedMs, task.progress.segmentMs),
  ),
  flagged: byProgress("Flags", (task) => task.progress.flagged),
  activeTime: byProgress("Active time", (task) => task.progress.activeMs),
  words: byProgress("Words", (task) => task.progress.words),
  verifiedWords: byProgress("Verified words", (task) => task.progress.verifiedWords),
  wer: byWer("Avg. Segment WER", "segmentWer"),
  minuteWer: byWer("Avg. Minute WER", "minuteWer"),
  wordsDelta: {
    label: "Words Δ",
    has: (task: Task) => task.progress.wordsDelta !== null,
    compare: (a: Task, b: Task) => (a.progress.wordsDelta ?? 0) - (b.progress.wordsDelta ?? 0),
  },
  speechRatio: byNumber("Speech ratio", "speech_ratio"),
  ...scoreSorts,
};

export type TaskView = {
  search: string;
  stage: string;
  status: string;
  duration: string;
  minWords: string;
  maxWords: string;
  annotator: string;
  reviewer: string;
  metadata: Record<string, string>;
  scores: Record<string, string>;
  progress: Record<string, string>;
  sort: string;
  descending: boolean;
};

export function readTaskView(params: URLSearchParams): TaskView {
  const sort = params.get("sort") ?? "";
  return {
    search: params.get("search") ?? "",
    stage: params.get("stage") ?? "",
    status: params.get("status") ?? "",
    duration: params.get("duration") ?? "",
    minWords: params.get("minWords") ?? "",
    maxWords: params.get("maxWords") ?? "",
    annotator: params.get("annotator") ?? "",
    reviewer: params.get("reviewer") ?? "",
    metadata: Object.fromEntries(
      METADATA_FILTERS.map(({ key }) => [key, params.get(`meta.${key}`) ?? ""]),
    ),
    scores: Object.fromEntries(
      SCORE_COLUMNS.map(({ key }) => [key, params.get(`score.${key}`) ?? ""]),
    ),
    progress: Object.fromEntries(
      Object.keys(PROGRESS_FILTERS).map((key) => [key, params.get(`progress.${key}`) ?? ""]),
    ),
    sort: Object.hasOwn(TASK_SORTS, sort) ? sort : "created",
    descending: params.get("order") === "desc",
  };
}

export function restrictTaskView(
  view: TaskView,
  { filters, sorting }: { filters: boolean; sorting: boolean },
): TaskView {
  const unfiltered = readTaskView(new URLSearchParams());
  const { search, stage, status, sort, descending } = view;
  const kept = filters ? view : { ...unfiltered, search, stage, status, sort, descending };
  return sorting ? kept : { ...kept, sort: unfiltered.sort, descending: false };
}

export function taskViewQuery(view: TaskView): string {
  const { sort, descending, metadata, scores, progress, ...filters } = view;
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  for (const [key, value] of Object.entries(metadata)) {
    if (value) params.set(`meta.${key}`, value);
  }
  for (const [key, value] of Object.entries(scores)) {
    if (value) params.set(`score.${key}`, value);
  }
  for (const [key, value] of Object.entries(progress)) {
    if (value) params.set(`progress.${key}`, value);
  }
  if (sort !== "created") params.set("sort", sort);
  if (descending) params.set("order", "desc");
  return params.toString();
}

export function isFiltered(view: TaskView): boolean {
  const { search, stage, status, duration, minWords, maxWords, annotator, reviewer } = view;
  return [
    search,
    stage,
    status,
    duration,
    minWords,
    maxWords,
    annotator,
    reviewer,
    ...Object.values(view.metadata),
    ...Object.values(view.scores),
    ...Object.values(view.progress),
  ].some(Boolean);
}

function matchesPerson(person: Task["assignee"], wanted: string): boolean {
  if (!wanted) return true;
  return wanted === NOBODY ? person === null : person?.id === wanted;
}

function inBucket(
  value: number | undefined,
  buckets: Record<string, { min: number; max: number }>,
  wanted: string,
): boolean {
  const range = buckets[wanted];
  return !range || (value !== undefined && value >= range.min && value < range.max);
}

function matches(task: Task, view: TaskView): boolean {
  const search = view.search.trim().toLowerCase();
  const text = `${task.name} ${task.audio.originalName} ${task.metadata.title ?? ""}`.toLowerCase();
  return (
    text.includes(search) &&
    (!view.stage || task.stage === view.stage) &&
    (!view.status || task.status === view.status) &&
    inBucket(task.audio.durationMs, DURATION_FILTERS, view.duration) &&
    (!view.minWords || task.progress.words >= Number(view.minWords)) &&
    (!view.maxWords || task.progress.words <= Number(view.maxWords)) &&
    Object.entries(view.scores).every(([key, wanted]) =>
      inBucket(task.scores[key]?.mean, CONFIDENCE_FILTERS, wanted),
    ) &&
    Object.entries(view.progress).every(
      ([key, wanted]) => !wanted || PROGRESS_FILTERS[key]?.of(task) === wanted,
    ) &&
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
