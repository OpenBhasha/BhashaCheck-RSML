import { z } from "zod";

export const MAX_TRANSCRIPT_FILE_BYTES = 5 * 1024 * 1024;

export const TRANSCRIPT_EXTENSIONS = [".rsml", ".srt"] as const;

const transcriptFileNameSchema = z.string().trim().min(1).max(255);

const transcriptTextSchema = z.string().min(1).max(MAX_TRANSCRIPT_FILE_BYTES);

export const transcriptFileSchema = z.object({
  fileName: transcriptFileNameSchema,
  text: transcriptTextSchema,
});
export type TranscriptFile = z.infer<typeof transcriptFileSchema>;

export const transcriptImportRequestSchema = z.object({
  text: transcriptTextSchema,
  fileName: transcriptFileNameSchema.optional(),
  replaceExisting: z.boolean().default(false),
});
export type TranscriptImportRequest = z.input<typeof transcriptImportRequestSchema>;

export const transcriptImportResponseSchema = z.object({
  segmentsImported: z.int().min(0),
  configApplied: z.boolean(),
  configError: z.string().optional(),
  warnings: z.array(z.string()),
});
export type TranscriptImportResponse = z.infer<typeof transcriptImportResponseSchema>;

export const importSummarySchema = transcriptImportResponseSchema.pick({
  segmentsImported: true,
  warnings: true,
});
export type ImportSummary = z.infer<typeof importSummarySchema>;
