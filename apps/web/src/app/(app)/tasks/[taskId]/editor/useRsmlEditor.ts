import type { Preferences, TagOverrides } from "@bhashacheck/contracts";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { loadAnnotator, type RsmlAnnotator } from "@/lib/rsml";
import { type CompletionPreferences, preferDefaults } from "@/lib/rsmlDefaults";
import { accentsOf, vocabularyOf } from "@/lib/tagSets";

export type RsmlSettings = {
  enabled: boolean;
  tagOverrides: TagOverrides;
  renderMode: Preferences["renderMode"];
  hideDisfluencies: boolean;
  preferred: Omit<CompletionPreferences, "accents">;
};

function setSwitch(toggle: HTMLInputElement | null, on: boolean): void {
  if (toggle && toggle.checked !== on) toggle.click();
}

function applyDisplay(
  output: HTMLElement,
  { renderMode, hideDisfluencies }: Pick<RsmlSettings, "renderMode" | "hideDisfluencies">,
): void {
  const toolbar = output.querySelector(".rsml-toolbar");
  setSwitch(
    toolbar?.querySelector<HTMLInputElement>(".form-check-input") ?? null,
    renderMode === "normalized",
  );
  setSwitch(
    toolbar?.querySelector<HTMLInputElement>('[data-setting="hideDisfluencies"]') ?? null,
    hideDisfluencies,
  );
}

export function useRsmlEditor({
  enabled,
  readOnly,
  hostRef,
  outputRef,
  value,
  settings,
  onChange,
}: {
  enabled: boolean;
  readOnly: boolean;
  hostRef: RefObject<HTMLDivElement | null>;
  outputRef: RefObject<HTMLDivElement | null>;
  value: string;
  settings: RsmlSettings;
  onChange: (value: string) => void;
}): void {
  const annotatorRef = useRef<RsmlAnnotator | null>(null);
  const lastValue = useRef(value);
  const readSetup = useEffectEvent(() => ({ value, settings }));
  const changed = useEffectEvent(onChange);
  const { tagOverrides, renderMode, hideDisfluencies } = settings;

  useLayoutEffect(() => {
    const host = hostRef.current;
    const output = outputRef.current;
    if (!enabled || !host || !output) return;
    let cancelled = false;
    const setup = readSetup();
    const textarea = document.createElement("textarea");
    textarea.className = "rsml-textarea";
    textarea.spellcheck = false;
    textarea.readOnly = readOnly;
    textarea.value = setup.value;
    lastValue.current = setup.value;
    host.append(textarea);

    const rendered = new MutationObserver(() => {
      const annotator = annotatorRef.current;
      if (!annotator) return;
      const current = annotator.getValue();
      if (current === lastValue.current) return;
      lastValue.current = current;
      changed(current);
    });

    void loadAnnotator().then((Annotator) => {
      if (cancelled) return;
      annotatorRef.current = new Annotator({
        ...vocabularyOf(tagOverrides),
        textarea,
        output,
        disableCodeMirror: readOnly,
      });
      preferDefaults(annotatorRef.current, () => {
        const latest = readSetup().settings;
        return { ...latest.preferred, accents: accentsOf(latest.tagOverrides) };
      });
      applyDisplay(output, readSetup().settings);
      rendered.observe(output, { childList: true });
    });

    return () => {
      cancelled = true;
      rendered.disconnect();
      annotatorRef.current?.destroy();
      annotatorRef.current = null;
      textarea.remove();
      output.replaceChildren();
    };
  }, [enabled, readOnly, tagOverrides, hostRef, outputRef]);

  useEffect(() => {
    const annotator = annotatorRef.current;
    if (!annotator || value === lastValue.current) return;
    lastValue.current = value;
    annotator.setValue(value);
  }, [value]);

  useEffect(() => {
    const output = outputRef.current;
    if (output) applyDisplay(output, { renderMode, hideDisfluencies });
  }, [outputRef, tagOverrides, renderMode, hideDisfluencies]);
}
