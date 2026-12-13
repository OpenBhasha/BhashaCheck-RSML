import {
  languageCodeSchema,
  MAX_METADATA_KEYS,
  MAX_METADATA_VALUE_CHARS,
  metadataKeySchema,
  type ProjectAccess,
  SPEAKER_GENDERS,
  type Speaker,
  type SpeakerGender,
  TAG_DEFAULT_KEYS,
  type TagDefaults,
  type UpdateTaskDefaultsRequest,
} from "@bhashacheck/contracts";
import {
  type ParsedConfig,
  type ParsedCue,
  type RsmlSpeaker,
  spokenWords,
} from "@bhashacheck/rsml-format";
import { ForbiddenError } from "../../lib/errors";
import type { SegmentDraft } from "../segments/segments.service";
import type { LockedTask } from "../tasks/tasks.repository";

export function assertMayImport(task: LockedTask, access: ProjectAccess): void {
  if (access !== "manage" && task.stage === "verification") {
    throw new ForbiddenError("During verification only project admins can import a transcript");
  }
}

function genderOf(raw: string): SpeakerGender | undefined {
  const lower = raw.trim().toLowerCase();
  return SPEAKER_GENDERS.find((gender) => gender === lower);
}

function languageOf(raw: string | null): string | null | undefined {
  if (raw === null) return null;
  const parsed = languageCodeSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

function speakerOf(raw: RsmlSpeaker, warnings: string[]): Speaker {
  const gender = genderOf(raw.gender);
  const language = languageOf(raw.language);
  if (!gender) {
    warnings.push(`Speaker ${raw.id}: unknown gender "${raw.gender}", set to unspecified`);
  }
  if (language === undefined) {
    warnings.push(`Speaker ${raw.id}: "${raw.language ?? ""}" isn't a language code, left empty`);
  }
  return { id: raw.id, gender: gender ?? "unspecified", language: language ?? null };
}

export function importedRoster(
  existing: readonly Speaker[],
  config: ParsedConfig | null,
  cues: readonly ParsedCue[],
  warnings: string[],
): Speaker[] | null {
  const fromFile = config?.speakers?.map((speaker) => speakerOf(speaker, warnings));
  const roster = fromFile ?? [...existing];
  const known = new Set(roster.map((speaker) => speaker.id));
  let added = false;
  for (const legacy of cues.flatMap((cue) => cue.meta?.legacySpeakers ?? [])) {
    if (known.has(legacy.id)) continue;
    known.add(legacy.id);
    roster.push(speakerOf(legacy, warnings));
    added = true;
  }
  if (!fromFile && !added) return null;
  return roster.sort((a, b) => a.id - b.id);
}

export function segmentDrafts(
  cues: readonly ParsedCue[],
  speakerIds: ReadonlySet<number>,
): { drafts: SegmentDraft[]; unknownSpeakers: number } {
  let unknownSpeakers = 0;
  const drafts = cues.map((cue): SegmentDraft => {
    const base = { startMs: cue.startMs, endMs: cue.endMs, rsml: cue.text };
    if (!cue.meta) {
      return {
        ...base,
        speakerId: "default",
        verified: false,
        flagged: false,
        note: "",
        attributes: {},
      };
    }
    const { speakerId, verified, flagged, note, attributes } = cue.meta;
    const known = speakerId === null || speakerIds.has(speakerId);
    if (!known) unknownSpeakers += 1;
    return {
      ...base,
      speakerId: known ? speakerId : null,
      verified,
      flagged,
      note,
      attributes,
    };
  });
  return { drafts, unknownSpeakers };
}

export type StatedLanguage = { stated: false } | { stated: true; language: string | null };

export function statedCodeMixLanguage(config: ParsedConfig): StatedLanguage | null {
  if (config.defaultCodeMixLanguage === undefined) return { stated: false };
  const language = languageOf(config.defaultCodeMixLanguage);
  return language === undefined ? null : { stated: true, language };
}

const DEFAULT_LABELS = {
  defaultDialect: "dialect",
  defaultAccent: "accent",
  defaultDomain: "domain",
} as const;

export function statedTagDefaults(
  config: ParsedConfig,
  project: TagDefaults,
  warnings: string[],
): UpdateTaskDefaultsRequest {
  const patch: UpdateTaskDefaultsRequest = {};
  for (const key of TAG_DEFAULT_KEYS) {
    const stated = config[key];
    if (!stated) continue;
    const code = languageCodeSchema.safeParse(stated);
    if (!code.success) {
      warnings.push(`The file's default ${DEFAULT_LABELS[key]} isn't a valid code, skipped`);
      continue;
    }
    patch[key] = code.data === project[key] ? null : code.data;
  }
  return patch;
}

export function statedMetadata(config: ParsedConfig | null): Record<string, string> | null {
  if (!config?.metadata) return null;
  const entries = Object.entries(config.metadata)
    .filter(([key]) => metadataKeySchema.safeParse(key).success)
    .slice(0, MAX_METADATA_KEYS)
    .map(([key, value]) => [key, value.slice(0, MAX_METADATA_VALUE_CHARS)] as const);
  return Object.fromEntries(entries);
}

export function restoredMetadata(
  current: Record<string, string>,
  stated: Record<string, string> | null,
): Record<string, string> | null {
  if (!stated) return null;
  const entries = Object.entries(current);
  const sameEntries =
    entries.length === Object.keys(stated).length &&
    entries.every(([key, value]) => stated[key] === value);
  return entries.length === 0 || sameEntries ? stated : null;
}

export function draftTextOf(cues: readonly ParsedCue[]): string | null {
  if (cues.some((cue) => cue.meta?.verified)) return null;
  return [...cues]
    .sort((a, b) => a.startMs - b.startMs)
    .flatMap((cue) => spokenWords(cue.text))
    .join(" ");
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
