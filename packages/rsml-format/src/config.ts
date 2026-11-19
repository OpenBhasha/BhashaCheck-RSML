export const CONFIG_MARKER = "# BhashaCheck config";

export type TagSet = { tags: readonly string[] } | { legend: Readonly<Record<string, string>> };

export type RsmlSpeaker = { id: number; gender: string; language: string | null };

export type RsmlConfig = {
  versions: { bhashacheck: string; rsml: string };
  defaultCodeMixLanguage: string | null;
  speakers: readonly RsmlSpeaker[];
  tagSets: Readonly<Record<string, TagSet>>;
};

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function keyValue(key: string | number, value: string): string {
  return value ? `${key} = ${value}` : `${key} =`;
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

export function configToLines(config: RsmlConfig): string[] {
  const lines = [
    CONFIG_MARKER,
    "[versions]",
    keyValue("bhashacheck", config.versions.bhashacheck),
    keyValue("rsml", config.versions.rsml),
    "",
    "[settings]",
    keyValue("default_code_mixing_language", config.defaultCodeMixLanguage ?? ""),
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
  return lines;
}
