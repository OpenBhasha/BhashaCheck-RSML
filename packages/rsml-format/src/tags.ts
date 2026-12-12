import { CATEGORY_SPECS, type Category } from "./vocabulary";

export const BRACKET_TAG_RE = /^(\$\$|!!|[!#$])([A-Za-z][\w-]*)?\[/;

export const AT_TAG_RE = /^@([\w-]+)/;

type TagUse = { kind: string; name: string };

const BRACKET_KINDS: Record<string, string> = {
  "#": "entity",
  "!": "language",
  $$: "dialect",
  "!!": "domain",
  $: "accent",
};

const MAP_CATEGORY_KINDS: Partial<Record<Category, string>> = {
  entities: "entity",
  languages: "language",
  dialects: "dialect",
  domains: "domain",
};

export function matchBracket(text: string, start: number, open: string, close: string): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function closesBracketTag(text: string, openBracket: number): boolean {
  const closeBracket = matchBracket(text, openBracket, "[", "]");
  return (
    closeBracket !== -1 &&
    text[closeBracket + 1] === "(" &&
    matchBracket(text, closeBracket + 1, "(", ")") !== -1
  );
}

function atTagUse(name: string): TagUse {
  if (name.endsWith("-start")) return { kind: "span", name: name.slice(0, -6) };
  if (name.endsWith("-end")) return { kind: "span", name: name.slice(0, -4) };
  return { kind: "isolated", name };
}

export function findTagUses(text: string): TagUse[] {
  const uses: TagUse[] = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const bracket = BRACKET_TAG_RE.exec(rest);
    if (bracket) {
      const openBracket = i + bracket[0].length - 1;
      const kind = BRACKET_KINDS[bracket[1] ?? ""];
      if (kind && bracket[2] && closesBracketTag(text, openBracket)) {
        uses.push({ kind, name: bracket[2] });
      }
      i = openBracket + 1;
      continue;
    }
    const at = text[i] === "@" ? AT_TAG_RE.exec(rest) : null;
    if (at?.[1]) {
      uses.push(atTagUse(at[1]));
      i += at[0].length;
      continue;
    }
    i++;
  }
  return uses;
}

function usesEntry(use: TagUse, category: Category, value: string): boolean {
  const spec = CATEGORY_SPECS[category];
  if (spec.kind === "isolated") {
    return use.kind === "isolated" && use.name === (value.startsWith("@") ? value.slice(1) : value);
  }
  if (spec.kind === "span") return use.kind === "span" && use.name === value;
  if (use.kind !== MAP_CATEGORY_KINDS[category]) return false;
  const lowercase = "lowercaseKey" in spec && spec.lowercaseKey;
  return lowercase ? use.name.toLowerCase() === value.toLowerCase() : use.name === value;
}

export function countEntryUses(text: string, category: Category, value: string): number {
  return findTagUses(text).filter((use) => usesEntry(use, category, value)).length;
}
