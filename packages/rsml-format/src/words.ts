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

function changedParts(
  reference: readonly string[],
  draft: readonly string[],
): [readonly string[], readonly string[]] {
  const shorter = Math.min(reference.length, draft.length);
  let head = 0;
  while (head < shorter && reference[head] === draft[head]) head += 1;
  let tail = 0;
  while (tail < shorter - head && reference.at(-1 - tail) === draft.at(-1 - tail)) tail += 1;
  return [reference.slice(head, reference.length - tail), draft.slice(head, draft.length - tail)];
}

export function wordErrors(reference: readonly string[], draft: readonly string[]): number {
  const [wanted, given] = changedParts(reference, draft);
  let previous = Array.from({ length: given.length + 1 }, (_, index) => index);
  for (const [row, word] of wanted.entries()) {
    const current = [row + 1];
    for (const [column, other] of given.entries()) {
      current.push(
        Math.min(
          (previous[column] ?? 0) + Number(word !== other),
          (previous[column + 1] ?? 0) + 1,
          (current[column] ?? 0) + 1,
        ),
      );
    }
    previous = current;
  }
  return previous[given.length] ?? 0;
}
