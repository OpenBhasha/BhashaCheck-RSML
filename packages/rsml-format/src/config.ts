export const CONFIG_MARKER = "# BhashaCheck config";

export type TagSet = { tags: readonly string[] } | { legend: Readonly<Record<string, string>> };

export type RsmlSpeaker = { id: number; gender: string; language: string | null };

export type RsmlPerson = { id: string; name: string };

export type RsmlAnnotation = { annotator: RsmlPerson | null; reviewer?: RsmlPerson | null };

export type RsmlVersion = {
  number: number;
  event: string;
  stage: string;
  createdAt: string;
  author: RsmlPerson & { role: string };
  message: string;
  parentSha256: string | null;
};

export type RsmlConfig = {
  versions: { bhashacheck: string; rsml: string };
  defaultCodeMixLanguage: string | null;
  defaultDialect: string | null;
  defaultAccent: string | null;
  defaultDomain: string | null;
  speakers: readonly RsmlSpeaker[];
  tagSets: Readonly<Record<string, TagSet>>;
  annotation?: RsmlAnnotation;
  version?: RsmlVersion;
  metadata?: Readonly<Record<string, string>>;
};

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function keyValue(key: string | number, value: string): string {
  return value ? `${key} = ${value}` : `${key} =`;
}

function optionalLine(key: string, value: string | null): string[] {
  return value ? [keyValue(key, value)] : [];
}

type TagValues = readonly string[] | Readonly<Record<string, string>>;

function isTagList(value: TagValues): value is readonly string[] {
  return Array.isArray(value);
}

export function tagSetOf(value: TagValues): TagSet {
  if (isTagList(value)) return { tags: [...value] };
  const legend: Record<string, string> = {};
  for (const code of Object.keys(value).sort()) legend[code] = value[code] || code;
  return { legend };
}

function speakerLine(speaker: RsmlSpeaker): string {
  const parts = [oneLine(speaker.gender || "unspecified"), speaker.language ?? ""];
  return keyValue(speaker.id, parts.filter(Boolean).join(", "));
}

export type ParsedConfig = {
  versions?: { bhashacheck: string; rsml: string };
  defaultCodeMixLanguage?: string | null;
  defaultDialect?: string | null;
  defaultAccent?: string | null;
  defaultDomain?: string | null;
  speakers?: RsmlSpeaker[];
  metadata?: Record<string, string>;
  tagSets: Record<string, TagSet>;
};

const CONFIG_MARKER_RE = /^# (?:BhashaCheck|Rich Speech Editor) config[ \t]*$/gm;
const SECTION_RE = /^\[([^\]]+)\]$/;
const OWN_SECTIONS = new Set([
  "versions",
  "settings",
  "speakers",
  "tags",
  "annotation",
  "version",
  "metadata",
]);

export function splitOffConfig(text: string): { rest: string; configText: string | null } {
  let at = -1;
  for (const match of text.matchAll(CONFIG_MARKER_RE)) at = match.index;
  return at === -1
    ? { rest: text, configText: null }
    : { rest: text.slice(0, at), configText: text.slice(at) };
}

function splitKeyValue(line: string): [string, string] | null {
  const eq = line.indexOf("=");
  if (eq === -1) return null;
  return [line.slice(0, eq).trim(), line.slice(eq + 1).trim()];
}

function speakerFrom(key: string, value: string): RsmlSpeaker | null {
  if (!/^\d+$/.test(key)) return null;
  const id = Number(key);
  if (id < 1) return null;
  const comma = value.indexOf(",");
  const gender = oneLine(comma === -1 ? value : value.slice(0, comma));
  const language = comma === -1 ? "" : value.slice(comma + 1).trim();
  return { id, gender: gender || "unspecified", language: language || null };
}

function tagList(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function parseConfig(text: string): ParsedConfig {
  const config: ParsedConfig = { tagSets: {} };
  const versions = { bhashacheck: "", rsml: "" };
  let section = "";
  let legend: Record<string, string> | null = null;

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const header = SECTION_RE.exec(line);
    if (header) {
      section = (header[1] ?? "").trim();
      legend = OWN_SECTIONS.has(section) ? null : {};
      if (legend) config.tagSets[section] = { legend };
      if (section === "speakers") config.speakers = [];
      if (section === "versions") config.versions = versions;
      if (section === "metadata") config.metadata = {};
      continue;
    }
    const pair = splitKeyValue(line);
    if (!pair) continue;
    const [key, value] = pair;
    if (section === "versions" && (key === "bhashacheck" || key === "rsml")) {
      versions[key] = value;
    } else if (section === "settings") {
      if (key === "default_code_mixing_language" || key === "default_language") {
        config.defaultCodeMixLanguage = value || null;
      }
      if (key === "default_dialect") config.defaultDialect = value || null;
      if (key === "default_accent") config.defaultAccent = value || null;
      if (key === "default_domain") config.defaultDomain = value || null;
    } else if (section === "speakers") {
      const speaker = speakerFrom(key, value);
      if (speaker && !config.speakers?.some((known) => known.id === speaker.id)) {
        config.speakers?.push(speaker);
      }
    } else if (section === "metadata" && config.metadata) {
      config.metadata[key] = value;
    } else if (section === "tags") {
      config.tagSets[key] = { tags: tagList(value) };
    } else if (legend) {
      legend[key] = oneLine(value) || key;
    }
  }
  return config;
}

function personLines(role: string, person: RsmlPerson | null): string[] {
  return [
    keyValue(`${role}_id`, person?.id ?? ""),
    keyValue(`${role}_name`, oneLine(person?.name ?? "")),
  ];
}

function annotationLines({ annotator, reviewer }: RsmlAnnotation): string[] {
  const lines = ["", "[annotation]", ...personLines("annotator", annotator)];
  return reviewer === undefined ? lines : [...lines, ...personLines("reviewer", reviewer)];
}

function versionLines(version: RsmlVersion): string[] {
  return [
    "",
    "[version]",
    keyValue("number", String(version.number)),
    keyValue("event", version.event),
    keyValue("stage", version.stage),
    keyValue("created_at", version.createdAt),
    keyValue("author_id", version.author.id),
    keyValue("author_name", oneLine(version.author.name)),
    keyValue("author_role", version.author.role),
    keyValue("message", oneLine(version.message)),
    keyValue("parent_sha256", version.parentSha256 ?? ""),
  ];
}

function metadataLines(metadata: Readonly<Record<string, string>>): string[] {
  const entries = Object.entries(metadata);
  if (entries.length === 0) return [];
  return ["", "[metadata]", ...entries.map(([key, value]) => keyValue(key, oneLine(value)))];
}

export function configToLines(config: RsmlConfig): string[] {
  const lines = [
    CONFIG_MARKER,
    "[versions]",
    keyValue("bhashacheck", config.versions.bhashacheck),
    keyValue("rsml", config.versions.rsml),
    "",
    "[settings]",
    keyValue("default_code_mixing_language", config.defaultCodeMixLanguage ?? ""),
    ...optionalLine("default_dialect", config.defaultDialect),
    ...optionalLine("default_accent", config.defaultAccent),
    ...optionalLine("default_domain", config.defaultDomain),
    "",
    "[speakers]",
    ...config.speakers.map(speakerLine),
  ];
  const sets = Object.entries(config.tagSets);
  const lists = sets.filter(
    (entry): entry is [string, { tags: readonly string[] }] => "tags" in entry[1],
  );
  if (lists.length > 0) {
    lines.push("", "[tags]");
    for (const [key, set] of lists) lines.push(keyValue(key, set.tags.map(oneLine).join(", ")));
  }
  for (const [key, set] of sets) {
    if (!("legend" in set)) continue;
    lines.push("", `[${key}]`);
    for (const [code, label] of Object.entries(set.legend))
      lines.push(keyValue(code, oneLine(label)));
  }
  if (config.annotation) lines.push(...annotationLines(config.annotation));
  if (config.version) lines.push(...versionLines(config.version));
  if (config.metadata) lines.push(...metadataLines(config.metadata));
  return lines;
}
