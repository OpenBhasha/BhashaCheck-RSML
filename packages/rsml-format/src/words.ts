const TAG_RE = /(?:!!?|\$\$?|#)[\w-]*\[|\[/g;
const EVENT_RE = /(?<![\p{L}\p{M}\p{N}])[@&]\w[\w-]*/gu;
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{M}\p{N}‌‍]*/gu;

function closing(text: string, start: number, open: string, close: string): number {
  let depth = 0;
  for (let at = start; at < text.length; at += 1) {
    if (text[at] === open) depth += 1;
    if (text[at] === close && (depth -= 1) === 0) return at;
  }
  return -1;
}

function spoken(text: string): string {
  const tags = new RegExp(TAG_RE);
  let output = "";
  let copied = 0;
  for (let match = tags.exec(text); match; match = tags.exec(text)) {
    const start = tags.lastIndex - 1;
    const end = closing(text, start, "[", "]");
    if (end === -1 || text[end + 1] !== "(") continue;
    const normalizedEnd = closing(text, end + 1, "(", ")");
    if (normalizedEnd === -1) continue;
    output += text.slice(copied, match.index) + spoken(text.slice(start + 1, end));
    copied = tags.lastIndex = normalizedEnd + 1;
  }
  return (output + text.slice(copied)).replace(EVENT_RE, " ");
}

export function spokenWords(rsml: string): string[] {
  return spoken(rsml).normalize("NFC").toLowerCase().match(WORD_RE) ?? [];
}

export type SegmentWords = { words: number; draftWords: number; errors: number };

type Step = (spoken: number | null, drafted: number | null) => void;

type Range = { from: number; to: number; draftFrom: number; draftTo: number };

const EXACT_CELLS = 1_000_000;
const ANCHOR_WORDS = 3;

function uniqueRuns(words: readonly string[], from: number, to: number): Map<string, number> {
  const runs = new Map<string, number>();
  for (let at = from; at + ANCHOR_WORDS <= to; at += 1) {
    const run = words.slice(at, at + ANCHOR_WORDS).join(" ");
    runs.set(run, runs.has(run) ? -1 : at);
  }
  return runs;
}

function longestRising(pairs: readonly [number, number][]): [number, number][] {
  const ends: number[] = [];
  const previous: number[] = [];
  pairs.forEach(([, drafted], index) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((pairs[ends[middle] ?? 0]?.[1] ?? 0) < drafted) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? (ends[low - 1] ?? -1) : -1;
    ends[low] = index;
  });
  const chain: [number, number][] = [];
  for (let at = ends.at(-1) ?? -1; at >= 0; at = previous[at] ?? -1) {
    const pair = pairs[at];
    if (pair) chain.push(pair);
  }
  return chain.reverse();
}

function anchors(
  spoken: readonly string[],
  draft: readonly string[],
  { from, to, draftFrom, draftTo }: Range,
): [number, number][] {
  const drafted = uniqueRuns(draft, draftFrom, draftTo);
  const shared = [...uniqueRuns(spoken, from, to)].flatMap(([run, at]): [number, number][] => {
    const match = drafted.get(run) ?? -1;
    return at >= 0 && match >= 0 ? [[at, match]] : [];
  });
  return longestRising(shared);
}

function alignExactly(
  spoken: readonly string[],
  draft: readonly string[],
  { from, to, draftFrom, draftTo }: Range,
  step: Step,
): void {
  const rows = to - from;
  const columns = draftTo - draftFrom;
  const width = columns + 1;
  const moves = new Uint8Array((rows + 1) * width);
  let previous = Array.from({ length: width }, (_, index) => index);
  for (let row = 1; row <= rows; row += 1) {
    const current = [row];
    for (let column = 1; column <= columns; column += 1) {
      const kept =
        (previous[column - 1] ?? 0) +
        Number(spoken[from + row - 1] !== draft[draftFrom + column - 1]);
      const added = (previous[column] ?? 0) + 1;
      const best = Math.min(kept, added, (current[column - 1] ?? 0) + 1);
      current.push(best);
      moves[row * width + column] = best === kept ? 0 : best === added ? 1 : 2;
    }
    previous = current;
  }
  const path: [number | null, number | null][] = [];
  let row = rows;
  let column = columns;
  while (row > 0 || column > 0) {
    const move = row === 0 ? 2 : column === 0 ? 1 : moves[row * width + column];
    if (move !== 2) row -= 1;
    if (move !== 1) column -= 1;
    path.push([move === 2 ? null : from + row, move === 1 ? null : draftFrom + column]);
  }
  for (const [spokenAt, draftedAt] of path.reverse()) step(spokenAt, draftedAt);
}

function pairInOrder({ from, to, draftFrom, draftTo }: Range, step: Step): void {
  const longest = Math.max(to - from, draftTo - draftFrom);
  for (let at = 0; at < longest; at += 1) {
    step(from + at < to ? from + at : null, draftFrom + at < draftTo ? draftFrom + at : null);
  }
}

function align(
  spoken: readonly string[],
  draft: readonly string[],
  range: Range,
  step: Step,
): void {
  let { from, to, draftFrom, draftTo } = range;
  while (from < to && draftFrom < draftTo && spoken[from] === draft[draftFrom]) {
    step(from++, draftFrom++);
  }
  let tail = 0;
  while (from < to && draftFrom < draftTo && spoken[to - 1] === draft[draftTo - 1]) {
    to -= 1;
    draftTo -= 1;
    tail += 1;
  }
  const middle = { from, to, draftFrom, draftTo };
  if ((to - from + 1) * (draftTo - draftFrom + 1) <= EXACT_CELLS) {
    alignExactly(spoken, draft, middle, step);
  } else {
    const found = anchors(spoken, draft, middle);
    if (found.length === 0) pairInOrder(middle, step);
    else {
      let at = from;
      let draftAt = draftFrom;
      for (const [anchor, draftAnchor] of found) {
        if (anchor < at || draftAnchor < draftAt) continue;
        align(
          spoken,
          draft,
          { from: at, to: anchor, draftFrom: draftAt, draftTo: draftAnchor },
          step,
        );
        step(anchor, draftAnchor);
        at = anchor + 1;
        draftAt = draftAnchor + 1;
      }
      align(spoken, draft, { from: at, to, draftFrom: draftAt, draftTo }, step);
    }
  }
  for (let at = 0; at < tail; at += 1) step(to + at, draftTo + at);
}

export function compareWithDraft(
  segments: readonly (readonly string[])[],
  draft: readonly string[],
): SegmentWords[] {
  const compared = segments.map((words) => ({ words: words.length, draftWords: 0, errors: 0 }));
  const spoken = segments.flat();
  const owners = segments.flatMap((words, index) => words.map(() => index));
  let owner = owners[0] ?? 0;
  const range = { from: 0, to: spoken.length, draftFrom: 0, draftTo: draft.length };
  align(spoken, draft, range, (spokenAt, draftedAt) => {
    if (spokenAt !== null) owner = owners[spokenAt] ?? owner;
    const segment = compared[owner];
    if (!segment) return;
    if (draftedAt !== null) segment.draftWords += 1;
    if (spokenAt === null || draftedAt === null || spoken[spokenAt] !== draft[draftedAt]) {
      segment.errors += 1;
    }
  });
  return compared;
}
