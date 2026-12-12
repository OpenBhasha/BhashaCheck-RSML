import type { ParsedCue } from "./parse";

export type TextPart = { kind: "same" | "added" | "removed"; text: string };

export type CueChange =
  | { kind: "same" | "changed"; before: ParsedCue; after: ParsedCue }
  | { kind: "removed"; before: ParsedCue; after: null }
  | { kind: "added"; before: null; after: ParsedCue };

type Step<T> = { before: T; after: T } | { before: T; after: null } | { before: null; after: T };

// Longest common subsequence, as the list of steps that turn `before` into `after`.
function align<T>(
  before: readonly T[],
  after: readonly T[],
  keyOf: (item: T) => string,
): Step<T>[] {
  const a = before.map(keyOf);
  const b = after.map(keyOf);
  const width = b.length + 1;
  const length = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      length[i * width + j] =
        a[i] === b[j]
          ? (length[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(length[(i + 1) * width + j] ?? 0, length[i * width + j + 1] ?? 0);
    }
  }
  const steps: Step<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const left = before[i];
    const right = after[j];
    if (left !== undefined && right !== undefined && a[i] === b[j]) {
      steps.push({ before: left, after: right });
      i += 1;
      j += 1;
    } else if (
      left !== undefined &&
      (right === undefined ||
        (length[(i + 1) * width + j] ?? 0) >= (length[i * width + j + 1] ?? 0))
    ) {
      steps.push({ before: left, after: null });
      i += 1;
    } else if (right !== undefined) {
      steps.push({ before: null, after: right });
      j += 1;
    }
  }
  return steps;
}

function cueKey({ startMs, endMs, text, meta }: ParsedCue): string {
  return JSON.stringify([
    startMs,
    endMs,
    text,
    meta?.speakerId ?? null,
    meta?.verified ?? false,
    meta?.flagged ?? false,
    meta?.note ?? "",
    Object.entries(meta?.attributes ?? {}).sort(),
  ]);
}

function overlaps(a: ParsedCue, b: ParsedCue): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

function pairByTime(removed: ParsedCue[], added: ParsedCue[]): CueChange[] {
  const unused = [...added];
  const changes: CueChange[] = removed.map((before) => {
    const index = unused.findIndex((after) => overlaps(before, after));
    const [after] = index === -1 ? [] : unused.splice(index, 1);
    return after ? { kind: "changed", before, after } : { kind: "removed", before, after: null };
  });
  for (const after of unused) changes.push({ kind: "added", before: null, after });
  const startOf = (change: CueChange) => (change.after ?? change.before).startMs;
  return changes.sort((a, b) => startOf(a) - startOf(b));
}

export function diffCues(before: readonly ParsedCue[], after: readonly ParsedCue[]): CueChange[] {
  const changes: CueChange[] = [];
  let removed: ParsedCue[] = [];
  let added: ParsedCue[] = [];
  const flush = () => {
    changes.push(...pairByTime(removed, added));
    removed = [];
    added = [];
  };
  for (const step of align(before, after, cueKey)) {
    if (step.before && step.after) {
      flush();
      changes.push({ kind: "same", before: step.before, after: step.after });
    } else if (step.before) removed.push(step.before);
    else added.push(step.after);
  }
  flush();
  return changes;
}

export function diffWords(before: string, after: string): TextPart[] {
  const tokens = (text: string) => text.split(/(\s+)/).filter(Boolean);
  const parts: TextPart[] = [];
  for (const step of align(tokens(before), tokens(after), (token) => token)) {
    const kind = step.before === null ? "added" : step.after === null ? "removed" : "same";
    const text = step.after ?? step.before;
    const last = parts.at(-1);
    if (last?.kind === kind) last.text += text;
    else parts.push({ kind, text });
  }
  return parts;
}
