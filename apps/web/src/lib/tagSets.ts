import type { TagOverrides, TagSet } from "@bhashacheck/contracts";
import {
  type Vocabulary,
  type VocabularyOverrides,
  vocabularyFrom,
} from "@bhashacheck/rsml-format";

export function overridesFrom(tagSets: readonly TagSet[]): TagOverrides {
  return Object.fromEntries(
    tagSets
      .filter((set) => set.customized)
      .map((set) => [set.category, set.kind === "list" ? set.tags : set.legend]),
  );
}

function rsmlOverridesOf(overrides: TagOverrides): VocabularyOverrides {
  return Object.fromEntries(
    Object.entries(overrides).filter(([category]) => category !== "accents"),
  );
}

export function accentsOf(overrides: TagOverrides): Record<string, string> {
  const accents = overrides.accents;
  return accents && !Array.isArray(accents) ? accents : {};
}

export function vocabularyOf(overrides: TagOverrides): Vocabulary {
  return vocabularyFrom(rsmlOverridesOf(overrides));
}

export function languagesOf(overrides: TagOverrides): Record<string, string> {
  return vocabularyOf(overrides).languages;
}
