export const LIST_CATEGORIES = [
  "hesitations",
  "isolatedParalinguistics",
  "isolatedOther",
  "disfluencySpans",
  "paralinguisticSpans",
  "prosodySpans",
] as const;

export const MAP_CATEGORIES = ["entities", "languages", "dialects", "domains"] as const;

export type ListCategory = (typeof LIST_CATEGORIES)[number];

export type MapCategory = (typeof MAP_CATEGORIES)[number];

export type Category = ListCategory | MapCategory;

export type Vocabulary = { [K in ListCategory]: string[] } & {
  [K in MapCategory]: Record<string, string>;
};

export type VocabularyOverrides = Partial<{
  [K in Category]: K extends ListCategory ? readonly string[] : Readonly<Record<string, string>>;
}>;

type CategorySpec =
  { kind: "isolated" | "span"; tagCategory: string } | { kind: "map"; lowercaseKey?: boolean };

export const CATEGORY_SPECS: Readonly<Record<Category, CategorySpec>> = {
  hesitations: { kind: "isolated", tagCategory: "hesitation" },
  isolatedParalinguistics: { kind: "isolated", tagCategory: "paralinguistic" },
  isolatedOther: { kind: "isolated", tagCategory: "other" },
  disfluencySpans: { kind: "span", tagCategory: "disfluency" },
  paralinguisticSpans: { kind: "span", tagCategory: "paralinguistic" },
  prosodySpans: { kind: "span", tagCategory: "prosody" },
  entities: { kind: "map" },
  languages: { kind: "map", lowercaseKey: true },
  dialects: { kind: "map" },
  domains: { kind: "map" },
};

export const CATEGORIES: readonly Category[] = [...LIST_CATEGORIES, ...MAP_CATEGORIES];

export const DEFAULT_HESITATIONS: readonly string[] = [
  "@umm",
  "@uhh",
  "@hmm",
  "@ugh",
  "@huh",
  "@tsk",
  "@uh-huh",
  "@ehh",
  "@ooh",
  "@uhh-oh",
  "@ohh",
  "@ho",
];

const DEFAULT_ISOLATED_PARALINGUISTICS: readonly string[] = [
  "@laughter",
  "@cry",
  "@hum",
  "@breathe",
  "@sniff",
  "@nose-blowing",
  "@cough",
  "@sneeze",
  "@throat-clearing",
  "@yawn",
  "@eating-sounds",
  "@snore",
  "@groan",
  "@sigh",
];

const DEFAULT_ISOLATED_OTHER: readonly string[] = [
  "@unintelligible",
  "@stutter-block",
  "@short-pause",
  "@long-pause",
];

const DEFAULT_DISFLUENCY_SPANS: readonly string[] = [
  "filler",
  "repetition",
  "broken-word",
  "repair",
  "false-start",
  "prolongation",
];

const DEFAULT_PARALINGUISTIC_SPANS: readonly string[] = [
  "crying",
  "yelling",
  "laughing",
  "singing",
  "humming",
  "whistling",
  "whispering",
  "chanting",
];

const DEFAULT_PROSODY_SPANS: readonly string[] = [
  "emphasis",
  "falling-pitch",
  "raising-pitch",
  "high-pitch",
  "low-pitch",
  "fast-speech",
  "slow-speech",
];

const DEFAULT_ENTITY_MAP: Readonly<Record<string, string>> = {
  PER: "Person",
  GPE: "Geo Political Entity",
  FAC: "Facility",
  LOC: "Location",
  ITEM: "Item",
  WOA: "Work of Art",
  EVENT: "Event",
  SPORTS: "Sports",
  ORG: "Organization",
  GROUP: "Group",
  URL: "URL",
  BRAND: "Brand",
  HON: "Honorific",
  DATETIME: "Date/Time",
  MONEY: "Money",
  QUANT: "Quantity",
  NUM: "Number",
  LANG: "Language",
  LAW: "Law/Policy",
  ID: "Identifier",
};

const DEFAULT_LANGS: Readonly<Record<string, string>> = {
  en: "English",
  hi: "Hindi",
  bn: "Bengali",
  mr: "Marathi",
  te: "Telugu",
  ta: "Tamil",
  gu: "Gujarati",
  ur: "Urdu",
  kn: "Kannada",
  or: "Odia",
  ml: "Malayalam",
  pa: "Punjabi",
  as: "Assamese",
  mai: "Maithili",
  sat: "Santali",
  ks: "Kashmiri",
  ne: "Nepali",
  sd: "Sindhi",
  doi: "Dogri",
  kok: "Konkani",
  mni: "Manipuri",
  brx: "Bodo",
  sa: "Sanskrit",
};

const NAME_RE = /^[\w-]+$/;

const CODE_RE = /^[A-Za-z][\w-]*$/;

export class VocabularyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VocabularyError";
  }
}

function isListCategory(category: Category): category is ListCategory {
  return CATEGORY_SPECS[category].kind !== "map";
}

export function isValidName(name: unknown): boolean {
  return typeof name === "string" && NAME_RE.test(name);
}

export function isValidCode(code: unknown): boolean {
  return typeof code === "string" && CODE_RE.test(code);
}

export function defaultVocabulary(): Vocabulary {
  return {
    hesitations: [...DEFAULT_HESITATIONS],
    isolatedParalinguistics: [...DEFAULT_ISOLATED_PARALINGUISTICS],
    isolatedOther: [...DEFAULT_ISOLATED_OTHER],
    disfluencySpans: [...DEFAULT_DISFLUENCY_SPANS],
    paralinguisticSpans: [...DEFAULT_PARALINGUISTIC_SPANS],
    prosodySpans: [...DEFAULT_PROSODY_SPANS],
    entities: { ...DEFAULT_ENTITY_MAP },
    languages: { ...DEFAULT_LANGS },
    dialects: {},
    domains: {},
  };
}

export function vocabularyFrom(overrides: VocabularyOverrides): Vocabulary {
  const vocabulary = defaultVocabulary();
  for (const category of LIST_CATEGORIES) {
    const value = overrides[category];
    if (value) vocabulary[category] = [...value];
  }
  for (const category of MAP_CATEGORIES) {
    const value = overrides[category];
    if (value) vocabulary[category] = { ...value };
  }
  return vocabulary;
}

function stripAt(tag: string): string {
  return tag.startsWith("@") ? tag.slice(1) : tag;
}

function ownerOf(vocabulary: Vocabulary, kind: "isolated" | "span", name: string): string | null {
  for (const category of LIST_CATEGORIES) {
    const spec = CATEGORY_SPECS[category];
    if (spec.kind !== kind) continue;
    const names = kind === "isolated" ? vocabulary[category].map(stripAt) : vocabulary[category];
    if (names.includes(name)) return spec.tagCategory;
  }
  return null;
}

function addTag(
  vocabulary: Vocabulary,
  category: ListCategory,
  kind: "isolated" | "span",
  tagCategory: string,
  raw: string,
): boolean {
  if (kind === "isolated" && !raw.trim()) {
    throw new VocabularyError(`add("${category}", ...) needs a non-empty tag name.`);
  }
  const bare = kind === "isolated" ? stripAt(raw) : raw;
  if (!isValidName(bare)) {
    const label = kind === "isolated" ? `tag name "@${bare}"` : `span name "${bare}"`;
    throw new VocabularyError(`Invalid ${label} — only letters, numbers, "_" and "-" are allowed.`);
  }
  const owner = ownerOf(vocabulary, kind, bare);
  if (owner && owner !== tagCategory) {
    const label =
      kind === "isolated"
        ? `"@${bare}" is already registered as a ${owner} tag`
        : `"${bare}" is already registered as a ${owner} span`;
    throw new VocabularyError(`${label}. Remove it first or choose a different name.`);
  }
  const stored = kind === "isolated" ? `@${bare}` : bare;
  if (vocabulary[category].includes(stored)) return false;
  vocabulary[category].push(stored);
  return true;
}

function mapKey(spec: CategorySpec, code: string): string {
  return spec.kind === "map" && spec.lowercaseKey ? code.toLowerCase() : code;
}

function setMapEntry(
  vocabulary: Vocabulary,
  category: MapCategory,
  spec: CategorySpec,
  code: string,
  label: string | undefined,
): boolean {
  if (!code.trim()) throw new VocabularyError(`add("${category}", ...) needs a non-empty code.`);
  if (!isValidCode(code)) {
    throw new VocabularyError(
      `Invalid code "${code}" — start with a letter, then use only letters, numbers, "_" and "-".`,
    );
  }
  const key = mapKey(spec, code);
  vocabulary[category][key] = label === undefined || label === "" ? key : label;
  return true;
}

export function addEntry(
  vocabulary: Vocabulary,
  category: Category,
  value: string,
  label?: string,
): boolean {
  const spec = CATEGORY_SPECS[category];
  if (isListCategory(category) && spec.kind !== "map") {
    return addTag(vocabulary, category, spec.kind, spec.tagCategory, value);
  }
  return setMapEntry(vocabulary, category as MapCategory, spec, value, label);
}

export function removeEntry(vocabulary: Vocabulary, category: Category, value: string): boolean {
  const spec = CATEGORY_SPECS[category];
  if (!isListCategory(category)) {
    const key = mapKey(spec, value);
    if (!(key in vocabulary[category])) return false;
    delete vocabulary[category][key];
    return true;
  }
  const stored = spec.kind === "isolated" ? `@${stripAt(value)}` : value;
  const index = vocabulary[category].indexOf(stored);
  if (index === -1) return false;
  vocabulary[category].splice(index, 1);
  return true;
}
