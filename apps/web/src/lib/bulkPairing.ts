import { MAX_TRANSCRIPT_FILE_BYTES, TRANSCRIPT_EXTENSIONS } from "@bhashacheck/contracts";
import { parseTranscript } from "@bhashacheck/rsml-format";
import { audioContentType } from "./upload";

export const MAX_BULK_ROWS = 100;

export const ACCEPTED_TRANSCRIPTS = TRANSCRIPT_EXTENSIONS.join(",");

export type FileKind = "audio" | "transcript";

export type TranscriptCheck = { cues: number; problem: string | null };

export type RowState = "ready" | "uploading" | "creating" | "done" | "failed";

export type BulkRow = {
  key: string;
  name: string;
  audio: File[];
  transcripts: File[];
  check: TranscriptCheck | null;
  noTranscript: boolean;
  allowDuplicate: boolean;
  state: RowState;
  progress: number;
  error: string | null;
  storageKey: string | null;
  warnings: string[];
};

export type RowIssue = { kind: "duplicate" | "blocking"; text: string };

export type Slot = { key: string; kind: FileKind };

export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return (dot > 0 ? fileName.slice(0, dot) : fileName).trim();
}

function keyOf(fileName: string): string {
  return baseName(fileName).toLowerCase();
}

export function kindOf(file: File): FileKind | null {
  const lower = file.name.toLowerCase();
  if (TRANSCRIPT_EXTENSIONS.some((extension) => lower.endsWith(extension))) return "transcript";
  return audioContentType(file) ? "audio" : null;
}

function emptyRow(key: string, name: string): BulkRow {
  return {
    key,
    name,
    audio: [],
    transcripts: [],
    check: null,
    noTranscript: false,
    allowDuplicate: false,
    state: "ready",
    progress: 0,
    error: null,
    storageKey: null,
    warnings: [],
  };
}

function withFile(row: BulkRow, file: File, kind: FileKind): BulkRow {
  const list = kind === "audio" ? row.audio : row.transcripts;
  if (list.some((known) => known.name === file.name && known.size === file.size)) return row;
  if (kind === "audio") return { ...row, audio: [...row.audio, file], storageKey: null };
  return { ...row, transcripts: [...row.transcripts, file], check: null, noTranscript: false };
}

export function addFiles(
  rows: readonly BulkRow[],
  files: readonly File[],
  slot: Slot | null,
): { rows: BulkRow[]; ignored: string[] } {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const ignored: string[] = [];
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind || (slot && slot.kind !== kind)) {
      ignored.push(file.name);
      continue;
    }
    const key = slot?.key ?? keyOf(file.name);
    const row = byKey.get(key) ?? emptyRow(key, baseName(file.name));
    byKey.set(key, withFile(row, file, kind));
  }
  const sorted = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { rows: sorted, ignored };
}

export function withoutFile(row: BulkRow, file: File): BulkRow {
  if (row.audio.includes(file)) {
    return { ...row, audio: row.audio.filter((known) => known !== file), storageKey: null };
  }
  return { ...row, transcripts: row.transcripts.filter((known) => known !== file), check: null };
}

export async function checkTranscript(file: File): Promise<TranscriptCheck> {
  if (file.size > MAX_TRANSCRIPT_FILE_BYTES) {
    return { cues: 0, problem: `Larger than ${MAX_TRANSCRIPT_FILE_BYTES / 1024 / 1024} MB` };
  }
  try {
    const { cues } = parseTranscript(await file.text());
    return cues.length > 0
      ? { cues: cues.length, problem: null }
      : { cues: 0, problem: "No cues found in this file" };
  } catch {
    return { cues: 0, problem: "This file couldn't be read" };
  }
}

export function issuesOf(row: BulkRow, existingNames: ReadonlySet<string>): RowIssue[] {
  const issues: RowIssue[] = [];
  const blocking = (text: string) => issues.push({ kind: "blocking", text });
  if (row.audio.length === 0) blocking("Add the recording");
  if (row.audio.length > 1) blocking("Keep only one recording for this name");
  if (row.transcripts.length > 1) blocking("Keep only one transcript for this name");
  if (row.transcripts.length === 0 && !row.noTranscript) {
    blocking("Add a transcript, or choose No transcript");
  }
  if (row.transcripts.length === 1 && !row.check) blocking("Checking the transcript…");
  if (row.check?.problem) blocking(row.check.problem);
  if (existingNames.has(row.key) && !row.allowDuplicate) {
    issues.push({ kind: "duplicate", text: `A task named ${row.name} already exists` });
  }
  return issues;
}
