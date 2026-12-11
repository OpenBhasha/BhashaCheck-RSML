import {
  MAX_NOTE_LENGTH,
  MAX_RSML_LENGTH,
  MIN_SEGMENT_MS,
  type SegmentSnapshot,
  type UpdateSegmentRequest,
} from "@bhashacheck/contracts";
import { spokenWords, wordErrors } from "@bhashacheck/rsml-format";
import { RuleViolationError } from "../../lib/errors";

export function clampTime(ms: number, durationMs: number): number {
  return Math.min(Math.max(ms, 0), durationMs);
}

export function assertMinimumLength(startMs: number, endMs: number): void {
  if (endMs - startMs < MIN_SEGMENT_MS) {
    throw new RuleViolationError(`A segment must last at least ${MIN_SEGMENT_MS} ms`);
  }
}

export function fitToAudio<T extends { startMs: number; endMs: number }>(
  segment: T,
  durationMs: number,
): T | null {
  const startMs = clampTime(segment.startMs, durationMs);
  const endMs = clampTime(segment.endMs, durationMs);
  return endMs - startMs < MIN_SEGMENT_MS ? null : { ...segment, startMs, endMs };
}

export function assertTextLimits(segment: { rsml: string; note: string }, position: number): void {
  if (segment.rsml.length > MAX_RSML_LENGTH) {
    throw new RuleViolationError(
      `Segment ${position} has more than ${MAX_RSML_LENGTH} characters of text`,
    );
  }
  if (segment.note.length > MAX_NOTE_LENGTH) {
    throw new RuleViolationError(
      `Segment ${position} has a note longer than ${MAX_NOTE_LENGTH} characters`,
    );
  }
}

export function applyPatch(
  current: SegmentSnapshot,
  patch: UpdateSegmentRequest,
  durationMs: number,
): SegmentSnapshot {
  const next: SegmentSnapshot = {
    startMs: clampTime(patch.startMs ?? current.startMs, durationMs),
    endMs: clampTime(patch.endMs ?? current.endMs, durationMs),
    rsml: patch.rsml ?? current.rsml,
    speakerId: patch.speakerId === undefined ? current.speakerId : patch.speakerId,
    verified: patch.verified ?? current.verified,
    flagged: patch.flagged ?? current.flagged,
    note: patch.note ?? current.note,
  };
  assertMinimumLength(next.startMs, next.endMs);
  return next;
}

export function sameSnapshot(a: SegmentSnapshot, b: SegmentSnapshot): boolean {
  return (
    a.startMs === b.startMs &&
    a.endMs === b.endMs &&
    a.rsml === b.rsml &&
    a.speakerId === b.speakerId &&
    a.verified === b.verified &&
    a.flagged === b.flagged &&
    a.note === b.note
  );
}

function joinNonEmpty(parts: readonly string[], separator: string): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(separator);
}

export function mergeSnapshots(first: SegmentSnapshot, second: SegmentSnapshot): SegmentSnapshot {
  return {
    startMs: first.startMs,
    endMs: Math.max(first.endMs, second.endMs),
    rsml: joinNonEmpty([first.rsml, second.rsml], " "),
    speakerId: first.speakerId ?? second.speakerId,
    verified: false,
    flagged: first.flagged || second.flagged,
    note: joinNonEmpty([first.note, second.note], " / "),
  };
}

export function assertSplitPoint(segment: SegmentSnapshot, atMs: number): void {
  if (atMs <= segment.startMs + MIN_SEGMENT_MS || atMs >= segment.endMs - MIN_SEGMENT_MS) {
    throw new RuleViolationError(
      `Split more than ${MIN_SEGMENT_MS} ms inside the segment, so both halves keep some audio`,
    );
  }
}

export function wordStats(rsml: string, draftRsml: string | null) {
  const words = spokenWords(rsml);
  const draft = draftRsml === null ? null : spokenWords(draftRsml);
  return {
    words: words.length,
    draftRsml,
    draftWords: draft?.length ?? null,
    wordErrors: draft ? wordErrors(words, draft) : null,
  };
}

export function mergeDrafts(first: string | null, second: string | null): string | null {
  return first === null || second === null ? null : joinNonEmpty([first, second], " ");
}
