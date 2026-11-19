import { configToLines, type RsmlConfig } from "./config";
import { formatTimestamp } from "./timestamps";

export type RsmlSegment = {
  startMs: number;
  endMs: number;
  rsml: string;
  speakerId: number | null;
  verified: boolean;
  flagged: boolean;
  note: string;
};

function escapeNote(note: string): string {
  return note.replace(/\\/g, "\\\\").replace(/\n/g, "\\n");
}

function flag(value: boolean): string {
  return value ? "1" : "0";
}

function metaLine(segment: RsmlSegment): string {
  const primary = segment.speakerId === null ? "" : String(segment.speakerId);
  return `primary=${primary}|verified=${flag(segment.verified)}|flagged=${flag(segment.flagged)}|note=${escapeNote(segment.note)}`;
}

function cueLines(segment: RsmlSegment, index: number): string[] {
  return [
    String(index + 1),
    `${formatTimestamp(segment.startMs)} --> ${formatTimestamp(segment.endMs)}`,
    metaLine(segment),
    segment.rsml.trim(),
    "",
  ];
}

export function buildRsml(segments: readonly RsmlSegment[], config: RsmlConfig): string {
  const ordered = [...segments].sort((a, b) => a.startMs - b.startMs);
  const lines = [...ordered.flatMap(cueLines), ...configToLines(config)];
  return `${lines.join("\n").trim()}\n`;
}
