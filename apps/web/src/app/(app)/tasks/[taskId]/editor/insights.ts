import type { TagOverrides } from "@bhashacheck/contracts";
import { AT_TAG_RE, BRACKET_TAG_RE, matchBracket, type Vocabulary } from "@bhashacheck/rsml-format";
import { accentsOf, vocabularyOf } from "@/lib/tagSets";

const CATEGORIES = {
  languages: "Code-mixing",
  entities: "Named entities",
  disfluencySpans: "Disfluencies",
  paralinguisticSpans: "Paralinguistic spans",
  prosodySpans: "Prosody spans",
  hesitations: "Hesitations",
  isolatedParalinguistics: "Paralinguistics (isolated)",
  isolatedOther: "Other isolated tags",
  dialects: "Dialects",
  domains: "Domains",
  accents: "Accents",
  mispronunciations: "Mispronunciations",
  unknownTags: "Unrecognized @-tags",
  unknownSpans: "Unrecognized span tags",
} as const;

type CategoryKey = keyof typeof CATEGORIES;

const UNKNOWN: readonly CategoryKey[] = ["unknownTags", "unknownSpans"];
const UNSPECIFIED = "(unspecified)";
const BRACKET_CATEGORIES: Record<string, CategoryKey> = {
  "!": "languages",
  "#": "entities",
  $: "accents",
  $$: "dialects",
  "!!": "domains",
};

export type InsightEntry = { code: string; label: string | null; count: number };

export type InsightCategory = {
  key: CategoryKey;
  label: string;
  total: number;
  entries: InsightEntry[] | null;
};

export type Insights = {
  totalSegments: number;
  taggedSegments: number;
  total: number;
  categories: InsightCategory[];
};

type Use = { category: CategoryKey; code: string };

type Lookups = { isolated: Map<string, CategoryKey>; spans: Map<string, CategoryKey> };

function lookupsOf(vocabulary: Vocabulary): Lookups {
  const isolated = new Map<string, CategoryKey>();
  const spans = new Map<string, CategoryKey>();
  for (const key of ["hesitations", "isolatedParalinguistics", "isolatedOther"] as const) {
    for (const tag of vocabulary[key]) isolated.set(tag.replace(/^@/, ""), key);
  }
  for (const key of ["disfluencySpans", "paralinguisticSpans", "prosodySpans"] as const) {
    for (const name of vocabulary[key]) spans.set(name, key);
  }
  return { isolated, spans };
}

type BracketTag = { use: Use; inner: string; end: number };

function bracketTagAt(text: string, at: number): BracketTag | null {
  const prefixed = BRACKET_TAG_RE.exec(text.slice(at));
  if (!prefixed && text[at] !== "[") return null;
  const open = prefixed ? at + prefixed[0].length - 1 : at;
  const close = matchBracket(text, open, "[", "]");
  if (close === -1 || text[close + 1] !== "(") return null;
  const end = matchBracket(text, close + 1, "(", ")");
  if (end === -1) return null;
  const category = BRACKET_CATEGORIES[prefixed?.[1] ?? ""] ?? "mispronunciations";
  const type = prefixed?.[2] || UNSPECIFIED;
  const code = category === "languages" && prefixed?.[2] ? type.toLowerCase() : type;
  return { use: { category, code }, inner: text.slice(open + 1, close), end: end + 1 };
}

function atUse(name: string, { isolated, spans }: Lookups): Use | null {
  if (name.endsWith("-end")) return null;
  if (name.endsWith("-start")) {
    const base = name.slice(0, -"-start".length);
    return { category: spans.get(base) ?? "unknownSpans", code: base };
  }
  return { category: isolated.get(name) ?? "unknownTags", code: name };
}

function usesIn(text: string, lookups: Lookups): Use[] {
  const uses: Use[] = [];
  let i = 0;
  while (i < text.length) {
    const bracket = bracketTagAt(text, i);
    if (bracket) {
      uses.push(bracket.use, ...usesIn(bracket.inner, lookups));
      i = bracket.end;
      continue;
    }
    const at = text[i] === "@" ? AT_TAG_RE.exec(text.slice(i)) : null;
    if (at) {
      const use = atUse(at[1] ?? "", lookups);
      if (use) uses.push(use);
      i += at[0].length;
      continue;
    }
    i++;
  }
  return uses;
}

function entriesOf(uses: readonly Use[], labels: Readonly<Record<string, string>>): InsightEntry[] {
  const counts = new Map<string, number>();
  for (const { code } of uses) counts.set(code, (counts.get(code) ?? 0) + 1);
  return [...counts]
    .map(([code, count]) => ({ code, label: labels[code] ?? null, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

export function computeInsights(texts: readonly string[], overrides: TagOverrides): Insights {
  const vocabulary = vocabularyOf(overrides);
  const lookups = lookupsOf(vocabulary);
  const perSegment = texts.map((text) => usesIn(text, lookups));
  const uses = perSegment.flat();
  const labels: Partial<Record<CategoryKey, Readonly<Record<string, string>>>> = {
    languages: vocabulary.languages,
    entities: vocabulary.entities,
    dialects: vocabulary.dialects,
    domains: vocabulary.domains,
    accents: accentsOf(overrides),
  };
  const categories = (Object.keys(CATEGORIES) as CategoryKey[]).map((key) => {
    const own = uses.filter((use) => use.category === key);
    return {
      key,
      label: CATEGORIES[key],
      total: own.length,
      entries: key === "mispronunciations" ? null : entriesOf(own, labels[key] ?? {}),
    };
  });
  return {
    totalSegments: texts.length,
    taggedSegments: perSegment.filter((found) => found.length > 0).length,
    total: uses.length,
    categories: categories.filter(
      (category) => category.total > 0 || !UNKNOWN.includes(category.key),
    ),
  };
}
