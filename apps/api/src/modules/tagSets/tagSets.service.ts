import type {
  AddTagEntryRequest,
  TagOverrides,
  TagSet,
  TagSetCategory,
  TagUsageResponse,
} from "@bhashacheck/contracts";
import type { TagSet as RsmlTagSet } from "@bhashacheck/rsml-format";
import { VocabularyError } from "rsml/core";
import type { Db, Tx } from "../../db/client";
import { NotFoundError, RuleViolationError } from "../../lib/errors";
import {
  findOverrides,
  lockOverrides,
  saveOverrides,
  segmentTextsContaining,
} from "./tagSets.repository";
import {
  configTagSets,
  countUses,
  effectiveTagSets,
  sameEffectiveTagSets,
  withCategoryReset,
  withEntryAdded,
  withEntryRemoved,
  withImportedSets,
} from "./tagSets.rules";

export type TagSetsService = {
  list: (projectId: string) => Promise<TagSet[]>;
  add: (
    projectId: string,
    category: TagSetCategory,
    input: AddTagEntryRequest,
  ) => Promise<TagSet[]>;
  remove: (projectId: string, category: TagSetCategory, value: string) => Promise<TagSet[]>;
  reset: (projectId: string, category: TagSetCategory) => Promise<TagSet[]>;
  usage: (projectId: string, category: TagSetCategory, value: string) => Promise<TagUsageResponse>;
  forTranscript: (overrides: TagOverrides) => Record<string, RsmlTagSet>;
  importSets: (
    tx: Tx,
    projectId: string,
    sets: Readonly<Record<string, RsmlTagSet>>,
    options: { apply: boolean },
  ) => Promise<{ changed: boolean; skipped: string[] }>;
};

function asRuleViolation<T>(work: () => T): T {
  try {
    return work();
  } catch (err) {
    if (err instanceof VocabularyError) throw new RuleViolationError(err.message);
    throw err;
  }
}

function bareName(value: string): string {
  return value.startsWith("@") ? value.slice(1) : value;
}

export function createTagSetsService({ db }: { db: Db }): TagSetsService {
  async function overridesOf(projectId: string): Promise<TagOverrides> {
    const overrides = await findOverrides(db, projectId);
    if (!overrides) throw new NotFoundError("Project not found");
    return overrides;
  }

  function change(
    projectId: string,
    apply: (overrides: TagOverrides) => TagOverrides,
  ): Promise<TagSet[]> {
    return db.transaction(async (tx: Tx) => {
      const current = await lockOverrides(tx, projectId);
      if (!current) throw new NotFoundError("Project not found");
      const next = apply(current);
      await saveOverrides(tx, projectId, next);
      return effectiveTagSets(next);
    });
  }

  return {
    list: async (projectId) => effectiveTagSets(await overridesOf(projectId)),

    add: (projectId, category, { value, label }) =>
      change(projectId, (overrides) =>
        asRuleViolation(() => withEntryAdded(overrides, category, value, label)),
      ),

    remove: (projectId, category, value) =>
      change(projectId, (overrides) => {
        const next = withEntryRemoved(overrides, category, value);
        if (!next) throw new NotFoundError(`"${value}" isn't in this tag set`);
        return next;
      }),

    reset: (projectId, category) =>
      change(projectId, (overrides) => withCategoryReset(overrides, category)),

    usage: async (projectId, category, value) => {
      const rows = await segmentTextsContaining(db, projectId, bareName(value));
      const using = rows.filter((row) => countUses(row.rsml, category, value) > 0);
      return { segments: using.length, tasks: new Set(using.map((row) => row.taskId)).size };
    },

    forTranscript: configTagSets,

    importSets: async (tx, projectId, sets, { apply }) => {
      const current = apply
        ? await lockOverrides(tx, projectId)
        : await findOverrides(tx, projectId);
      if (!current) throw new NotFoundError("Project not found");
      const imported = asRuleViolation(() => withImportedSets(current, sets));
      const changed = !sameEffectiveTagSets(current, imported.overrides);
      if (apply && changed) await saveOverrides(tx, projectId, imported.overrides);
      return { changed, skipped: imported.skipped };
    },
  };
}
