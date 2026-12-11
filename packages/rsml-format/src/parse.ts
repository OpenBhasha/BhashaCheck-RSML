import { type ParsedConfig, parseConfig, splitOffConfig } from "./config";
import { parseTimestamp } from "./timestamps";

export type CueMeta = {
  speakerId: number | null;
  legacySpeakers: { id: number; gender: string; language: string | null }[];
  verified: boolean;
  flagged: boolean;
  note: string;
  attributes: Record<string, string>;
};

export type ParsedCue = {
  startMs: number;
  endMs: number;
  text: string;
  meta: CueMeta | null;
};

export type ParsedTranscript = { cues: ParsedCue[]; config: ParsedConfig | null };

const META_LINE_RE =
  /^primary=([^|]*)(?:\|speakers=([^|]*))?\|verified=([01])\|flagged=([01])((?:\|(?!note=)\w+=[^|]*)*)\|note=(.*)$/s;
const FIELDS_IN_NOTE_RE = /^[a-z_]+=[^;|\s]*(?:; [a-z_]+=[^;|\s]*)+$/;
const LEGACY_CONFIG_CUE_RE = /^\[bhashacheck-config v\d+\]/;
const WORD_LEVEL_RE = /^[ \t]+\d+:\d+:\d+[,.]\d+\s*-->/;

function unescapeNote(note: string): string {
  return note.replace(/\\\\|\\n/g, (match) => (match === "\\n" ? "\n" : "\\"));
}

function legacySpeakersOf(raw: string | undefined): CueMeta["legacySpeakers"] {
  if (!raw) return [];
  return raw.split(",").flatMap((entry) => {
    const [idText = "", gender, language] = entry.split(":");
    const id = Number.parseInt(idText, 10);
    if (!Number.isInteger(id) || id < 1) return [];
    return [{ id, gender: gender || "unspecified", language: language || null }];
  });
}

function attributesOf(raw: string): Record<string, string> {
  return Object.fromEntries(
    raw
      .split("|")
      .filter(Boolean)
      .map((pair) => {
        const eq = pair.indexOf("=");
        return [pair.slice(0, eq), pair.slice(eq + 1)];
      }),
  );
}

function parseMetaLine(line: string): CueMeta | null {
  const match = META_LINE_RE.exec(line);
  if (!match) return null;
  const [, primary = "", speakers, verified, flagged, extra = "", note = ""] = match;
  const speakerId = Number.parseInt(primary, 10);
  const misplaced = FIELDS_IN_NOTE_RE.test(note) ? note.split("; ") : [];
  return {
    speakerId: Number.isInteger(speakerId) ? speakerId : null,
    legacySpeakers: legacySpeakersOf(speakers),
    verified: verified === "1",
    flagged: flagged === "1",
    note: misplaced.length > 0 ? "" : unescapeNote(note),
    attributes: attributesOf([extra, ...misplaced].join("|")),
  };
}

function parseCue(block: string): ParsedCue | null {
  const lines = block.split("\n").filter((line) => line.trim() !== "");
  const first = lines[0];
  if (first === undefined) return null;
  let at = /^\d+$/.test(first.trim()) ? 1 : 0;
  const timeLine = lines[at] ?? "";
  if (!timeLine.includes("-->")) return null;
  const [rawStart = "", rawEnd = ""] = timeLine.split("-->");
  at += 1;
  const meta = parseMetaLine(lines[at] ?? "");
  if (meta) at += 1;
  const body = lines.slice(at);
  const wordLevelAt = body.findIndex((line) => WORD_LEVEL_RE.test(line));
  const text = (wordLevelAt === -1 ? body : body.slice(0, wordLevelAt)).join("\n").trim();
  if (LEGACY_CONFIG_CUE_RE.test(text)) return null;
  return { startMs: parseTimestamp(rawStart), endMs: parseTimestamp(rawEnd), text, meta };
}

export function parseTranscript(text: string): ParsedTranscript {
  const { rest, configText } = splitOffConfig(text.replace(/\r\n/g, "\n"));
  const cues = rest.split(/\n\s*\n/).flatMap((block) => {
    const cue = parseCue(block);
    return cue ? [cue] : [];
  });
  return { cues, config: configText === null ? null : parseConfig(configText) };
}
