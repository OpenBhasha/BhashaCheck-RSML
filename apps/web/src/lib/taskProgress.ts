import type { Task } from "@bhashacheck/contracts";
import { formatDuration } from "./format";

const HOUR_MS = 3_600_000;

export type Verification = "new" | "progress" | "done";

export const VERIFICATION_LABELS: Record<Verification, string> = {
  new: "Not started",
  progress: "In progress",
  done: "Verified",
};

export function verification({ progress }: Task): Verification {
  if (progress.verified === 0) return "new";
  return progress.verified === progress.segments ? "done" : "progress";
}

export function share(part: number, total: number): number {
  return total > 0 ? part / total : 0;
}

export function percent(part: number, total: number): string {
  return `${(100 * share(part, total)).toFixed(1)}%`;
}

export function productivity(verifiedMs: number, activeMs: number): string {
  if (activeMs === 0 || verifiedMs === 0) return "—";
  return `${formatDuration((verifiedMs * HOUR_MS) / activeMs)} / hr`;
}

export function werText(wer: number | null): string {
  return wer === null ? "—" : `${(100 * wer).toFixed(1)}%`;
}

function werOver(wer: number | null, count: number, unit: string): string {
  return wer === null ? "—" : `${werText(wer)} over ${count} ${unit}`;
}

export function signed(value: number | null): string {
  if (value === null) return "—";
  return value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString();
}

function activeFacts(people: Task["progress"]["activeByPerson"]): [label: string, value: string][] {
  if (people.length === 0) return [["Active time", "—"]];
  return people.map((person) => [`Active time: ${person.name}`, formatDuration(person.activeMs)]);
}

export function activeTotals(tasks: readonly Task[]): Task["progress"]["activeByPerson"] {
  const totals = new Map<string, Task["progress"]["activeByPerson"][number]>();
  for (const { progress } of tasks) {
    for (const person of progress.activeByPerson) {
      const before = totals.get(person.id)?.activeMs ?? 0;
      totals.set(person.id, { ...person, activeMs: before + person.activeMs });
    }
  }
  return [...totals.values()].sort((a, b) => b.activeMs - a.activeMs);
}

export function progressFacts({ progress, audio }: Task): [label: string, value: string][] {
  const { segments, verifiedMs, activeMs } = progress;
  return [
    ["Speakers", String(progress.speakers)],
    ["Transcribed segments", `${progress.transcribed} / ${segments}`],
    ["Verified segments", `${progress.verified} / ${segments}`],
    ["Flagged", String(progress.flagged)],
    ["Verified words", `${progress.verifiedWords} / ${progress.words}`],
    ["Words Δ", signed(progress.wordsDelta)],
    ["Avg. Segment WER", werOver(progress.segmentWer, progress.comparedSegments, "segments")],
    ["Avg. Minute WER", werOver(progress.minuteWer, progress.comparedMinutes, "minutes")],
    [
      "Verified audio",
      `${formatDuration(progress.verifiedRawMs)} / ${formatDuration(audio.durationMs)}`,
    ],
    ["Verified speech", `${formatDuration(verifiedMs)} / ${formatDuration(progress.segmentMs)}`],
    ...activeFacts(progress.activeByPerson),
    ["Productivity", productivity(verifiedMs, activeMs)],
  ];
}
