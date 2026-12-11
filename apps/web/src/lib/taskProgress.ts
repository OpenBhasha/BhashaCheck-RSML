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

export function signed(value: number | null): string {
  if (value === null) return "—";
  return value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString();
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
    [
      "Segment WER",
      progress.segmentWer === null
        ? "—"
        : `${werText(progress.segmentWer)} over ${progress.comparedSegments} segments`,
    ],
    [
      "Verified audio",
      `${formatDuration(progress.verifiedRawMs)} / ${formatDuration(audio.durationMs)}`,
    ],
    ["Verified speech", `${formatDuration(verifiedMs)} / ${formatDuration(progress.segmentMs)}`],
    ["Active time", activeMs ? formatDuration(activeMs) : "—"],
    ["Productivity", productivity(verifiedMs, activeMs)],
  ];
}
