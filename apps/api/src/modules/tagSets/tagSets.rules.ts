import {
  RSML_TAG_CATEGORIES,
  TAG_SET_CATEGORIES,
  type TagOverrides,
  type TagSet,
  type TagSetCategory,
} from "@bhashacheck/contracts";
import { type TagSet as RsmlTagSet, tagSetOf } from "@bhashacheck/rsml-format";
import {
  addEntry,
  CATEGORY_SPECS,
  type Category,
  countEntryUses,
  defaultVocabulary,
  findTagUses,
  isValidCode,
  isValidName,
  type ListCategory,
  removeEntry,
  type Vocabulary,
  VocabularyError,
  vocabularyFrom,
} from "rsml/core";

type Legend = Record<string, string>;

type TagValues = readonly string[] | Readonly<Legend>;

const ACCENTS = "accents";

function isRsmlCategory(category: TagSetCategory): category is Category {
  return category !== ACCENTS;
}

function isList(value: unknown): value is string[] {
  return Array.isArray(value);
}

function isLegend(value: unknown): value is Legend {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function vocabularyOf(overrides: TagOverrides): Vocabulary {
  const rsml: Record<string, string[] | Legend> = {};
  for (const category of RSML_TAG_CATEGORIES) {
    const value = overrides[category];
    if (value !== undefined) rsml[category] = value;
  }
  return vocabularyFrom(rsml);
}

function accentsOf(overrides: TagOverrides): Legend {
  const accents = overrides[ACCENTS];
  return isLegend(accents) ? accents : {};
}

export function effectiveTagSets(overrides: TagOverrides): TagSet[] {
  const vocabulary = vocabularyOf(overrides);
  const sets: TagSet[] = RSML_TAG_CATEGORIES.map((category) => {
    const value = vocabulary[category];
    const customized = category in overrides;
    return isList(value)
      ? { category, kind: "list", customized, tags: [...value] }
      : { category, kind: "map", customized, legend: { ...value } };
  });
  sets.push({
    category: ACCENTS,
    kind: "map",
    customized: ACCENTS in overrides,
    legend: accentsOf(overrides),
  });
  return sets;
}

function addAccent(overrides: TagOverrides, id: string, label: string | undefined): TagOverrides {
  if (!isValidCode(id)) {
    throw new VocabularyError(
      `Invalid accent id "${id}" — start with a letter, then use only letters, numbers, "_" and "-".`,
    );
  }
  return { ...overrides, [ACCENTS]: { ...accentsOf(overrides), [id]: label || id } };
}

export function withEntryAdded(
  overrides: TagOverrides,
  category: TagSetCategory,
  value: string,
  label: string | undefined,
): TagOverrides {
  if (!isRsmlCategory(category)) return addAccent(overrides, value, label);
  const vocabulary = vocabularyOf(overrides);
  addEntry(vocabulary, category, value, label);
  return { ...overrides, [category]: vocabulary[category] };
}

export function withEntryRemoved(
  overrides: TagOverrides,
  category: TagSetCategory,
  value: string,
): TagOverrides | null {
  if (!isRsmlCategory(category)) {
    const accents = accentsOf(overrides);
    if (!(value in accents)) return null;
    const rest = Object.fromEntries(Object.entries(accents).filter(([id]) => id !== value));
    return { ...overrides, [ACCENTS]: rest };
  }
  const vocabulary = vocabularyOf(overrides);
  if (!removeEntry(vocabulary, category, value)) return null;
  return { ...overrides, [category]: vocabulary[category] };
}

export function withCategoryReset(overrides: TagOverrides, category: TagSetCategory): TagOverrides {
  return Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== category));
}

export type ImportedTagSets = { overrides: TagOverrides; skipped: string[] };

function isTagSetCategory(key: string): key is TagSetCategory {
  return (TAG_SET_CATEGORIES as readonly string[]).includes(key);
}

function isListCategory(category: Category): category is ListCategory {
  return CATEGORY_SPECS[category].kind !== "map";
}

function bareName(tag: string): string {
  return tag.startsWith("@") ? tag.slice(1) : tag;
}

function importedAccents(set: RsmlTagSet, skipped: string[]): Legend | null {
  if (!("legend" in set)) {
    skipped.push("accents: expected `code = description` lines");
    return null;
  }
  const accents: Legend = {};
  for (const [id, label] of Object.entries(set.legend)) {
    if (isValidCode(id)) accents[id] = label || id;
    else skipped.push(`accents: "${id}"`);
  }
  return accents;
}

type CategoryImport = { category: Category; set: RsmlTagSet };

function fitsCategory(category: Category, set: RsmlTagSet): boolean {
  return isListCategory(category) === "tags" in set;
}

function clearCategory(vocabulary: Vocabulary, category: Category): void {
  if (isListCategory(category)) vocabulary[category] = [];
  else vocabulary[category] = {};
}

function isValidTag(category: Category, tag: string): boolean {
  return isValidName(CATEGORY_SPECS[category].kind === "isolated" ? bareName(tag) : tag);
}

function fillCategory(
  vocabulary: Vocabulary,
  { category, set }: CategoryImport,
  skipped: string[],
): void {
  if ("tags" in set) {
    for (const tag of set.tags) {
      if (isValidTag(category, tag)) addEntry(vocabulary, category, tag);
      else skipped.push(`${category}: "${tag}"`);
    }
    return;
  }
  for (const [code, label] of Object.entries(set.legend)) {
    if (isValidCode(code)) addEntry(vocabulary, category, code, label);
    else skipped.push(`${category}: "${code}"`);
  }
}

function sameTagSet(a: TagValues, b: TagValues): boolean {
  return JSON.stringify(tagSetOf(a)) === JSON.stringify(tagSetOf(b));
}

export function withImportedSets(
  overrides: TagOverrides,
  sets: Readonly<Record<string, RsmlTagSet>>,
): ImportedTagSets {
  const skipped: string[] = [];
  const imports: CategoryImport[] = [];
  let next: TagOverrides = { ...overrides };
  for (const [key, set] of Object.entries(sets)) {
    if (!isTagSetCategory(key)) {
      skipped.push(`"${key}" isn't a tag set BhashaCheck knows`);
    } else if (!isRsmlCategory(key)) {
      const accents = importedAccents(set, skipped);
      if (accents) next = { ...next, [ACCENTS]: accents };
    } else if (fitsCategory(key, set)) {
      imports.push({ category: key, set });
    } else {
      skipped.push(`${key}: not in the format this tag set uses`);
    }
  }

  const vocabulary = vocabularyOf(overrides);
  for (const { category } of imports) clearCategory(vocabulary, category);
  for (const entry of imports) fillCategory(vocabulary, entry, skipped);

  const defaults = defaultVocabulary();
  for (const { category } of imports) {
    const value = vocabulary[category];
    next = sameTagSet(value, defaults[category])
      ? withCategoryReset(next, category)
      : { ...next, [category]: value };
  }
  return { overrides: next, skipped };
}

export function sameEffectiveTagSets(a: TagOverrides, b: TagOverrides): boolean {
  return JSON.stringify(configTagSets(a)) === JSON.stringify(configTagSets(b));
}

export function configTagSets(overrides: TagOverrides): Record<string, RsmlTagSet> {
  return Object.fromEntries(
    effectiveTagSets(overrides).map((set) => [
      set.category,
      tagSetOf(set.kind === "list" ? set.tags : set.legend),
    ]),
  );
}

export function countUses(text: string, category: TagSetCategory, value: string): number {
  if (isRsmlCategory(category)) return countEntryUses(text, category, value);
  return findTagUses(text).filter((use) => use.kind === "accent" && use.name === value).length;
}
