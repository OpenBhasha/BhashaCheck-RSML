import { z } from "zod";
import { taskStageSchema } from "./tasks";

export const PROGRESS_GROUPS = ["day", "week", "month"] as const;
export const MAX_PROGRESS_DAYS = 366;

const DAY_MS = 86_400_000;

function isTimeZone(value: string): boolean {
  if (!/^[A-Za-z]+(\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const progressQuerySchema = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    group: z.enum(PROGRESS_GROUPS),
    stage: taskStageSchema.optional(),
    timeZone: z.string().max(60).refine(isTimeZone, "Unknown time zone"),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: "The start date is after the end date",
    path: ["from"],
  })
  .refine(
    (query) =>
      !query.from ||
      !query.to ||
      (Date.parse(query.to) - Date.parse(query.from)) / DAY_MS < MAX_PROGRESS_DAYS,
    { message: `Pick at most ${String(MAX_PROGRESS_DAYS)} days`, path: ["to"] },
  );
export type ProgressQuery = z.infer<typeof progressQuerySchema>;
export type ProgressGroup = ProgressQuery["group"];

const countSchema = z.int().min(0);

export const progressMetricsSchema = z.object({
  activeMs: countSchema,
  tasks: countSchema,
  audioMs: countSchema,
  segments: countSchema,
  speechMs: countSchema,
  submitted: countSchema,
});
export type ProgressMetrics = z.infer<typeof progressMetricsSchema>;

const progressSummarySchema = z.object({
  total: progressMetricsSchema,
  periods: z.array(progressMetricsSchema.extend({ start: z.iso.date() })),
});
export type ProgressSummary = z.infer<typeof progressSummarySchema>;

export const progressResponseSchema = z.object({
  people: z.array(progressSummarySchema.extend({ id: z.uuid(), name: z.string() })),
  everyone: progressSummarySchema,
});
export type ProgressResponse = z.infer<typeof progressResponseSchema>;
