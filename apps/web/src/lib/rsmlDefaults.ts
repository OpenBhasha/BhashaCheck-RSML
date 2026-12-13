import type { RsmlAnnotator, RsmlCompletionApply } from "./rsml";

export type CompletionPreferences = {
  language: string | null;
  dialect: string | null;
  accent: string | null;
  domain: string | null;
  accents: Record<string, string>;
};

const TRIGGER = /\$\$[\w-]*|!![\w-]*|[@#!$&][\w-]*/;
const DEFAULT_BOOST = 99;

function prefixOf(trigger: string): string {
  if (trigger.startsWith("$$") || trigger.startsWith("!!")) return trigger.slice(0, 2);
  return trigger.slice(0, 1);
}

function scaffold(tag: string): RsmlCompletionApply {
  return (view, _completion, from, to) => {
    const { doc } = view.state;
    const wrapped = /^\[([^\]]*)\](\([^)]*\))?/.exec(
      doc.sliceString(to, Math.min(to + 500, doc.length)),
    );
    const anchor = wrapped
      ? from + tag.length + 1 + (wrapped[1]?.length ?? 0) + (wrapped[2] ? 2 : 0)
      : from + tag.length + 3;
    view.dispatch({
      changes: { from, to, insert: wrapped ? tag : `${tag}[]()` },
      selection: { anchor },
      userEvent: "input.complete",
    });
  };
}

// Overrides rsml 3.5.1's private _cmComplete, as editor.richspeech.org does (D-086).
export function preferDefaults(annotator: RsmlAnnotator, read: () => CompletionPreferences): void {
  const original = annotator._cmComplete?.bind(annotator);
  if (!original) return;
  annotator._cmComplete = (context) => {
    const result = original(context);
    const trigger = context.matchBefore(TRIGGER);
    if (!result || !trigger) return result;
    const prefix = prefixOf(trigger.text);
    const preferences = read();
    const options = [...result.options];
    if (prefix === "$") {
      for (const [code, label] of Object.entries(preferences.accents).sort()) {
        options.push({ label: `$${code}`, detail: label, apply: scaffold(`$${code}`) });
      }
    }
    const preferred = {
      "!": preferences.language,
      $$: preferences.dialect,
      $: preferences.accent,
      "!!": preferences.domain,
    }[prefix];
    const index = options.findIndex((option) => option.label === `${prefix}${preferred ?? ""}`);
    const found = preferred ? options[index] : undefined;
    if (found) {
      options.splice(index, 1);
      options.unshift({ ...found, boost: DEFAULT_BOOST });
    }
    return { ...result, options };
  };
}
