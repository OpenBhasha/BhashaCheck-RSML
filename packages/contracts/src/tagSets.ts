import { z } from "zod";

export const RSML_TAG_CATEGORIES = [
  "hesitations",
  "isolatedParalinguistics",
  "isolatedOther",
  "disfluencySpans",
  "paralinguisticSpans",
  "prosodySpans",
  "entities",
  "languages",
  "dialects",
  "domains",
] as const;
export const TAG_SET_CATEGORIES = [...RSML_TAG_CATEGORIES, "accents"] as const;
export const tagSetCategorySchema = z.enum(TAG_SET_CATEGORIES);
export type TagSetCategory = z.infer<typeof tagSetCategorySchema>;

const tagSetBase = { category: tagSetCategorySchema, customized: z.boolean() };

export const tagSetSchema = z.discriminatedUnion("kind", [
  z.object({ ...tagSetBase, kind: z.literal("list"), tags: z.array(z.string()) }),
  z.object({ ...tagSetBase, kind: z.literal("map"), legend: z.record(z.string(), z.string()) }),
]);
export type TagSet = z.infer<typeof tagSetSchema>;

export const tagSetsResponseSchema = z.object({ tagSets: z.array(tagSetSchema) });
export type TagSetsResponse = z.infer<typeof tagSetsResponseSchema>;

export const tagSetParamsSchema = z.object({ category: tagSetCategorySchema });
export const tagEntryParamsSchema = tagSetParamsSchema.extend({
  value: z.string().min(1).max(64),
});

export const addTagEntryRequestSchema = z.object({
  value: z.string().trim().min(1).max(64),
  label: z
    .string()
    .trim()
    .max(200)
    .regex(/^[^\r\n]*$/, "Use a single line")
    .optional(),
});
export type AddTagEntryRequest = z.infer<typeof addTagEntryRequestSchema>;

export const tagUsageResponseSchema = z.object({
  segments: z.int().min(0),
  tasks: z.int().min(0),
});
export type TagUsageResponse = z.infer<typeof tagUsageResponseSchema>;
