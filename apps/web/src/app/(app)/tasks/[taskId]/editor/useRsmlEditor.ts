import type { Preferences, TagOverrides } from "@bhashacheck/contracts";
import type RSMLAnnotator from "rsml";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { accentsOf, vocabularyOf } from "@/lib/tagSets";

export type RsmlSettings = {
  tagOverrides: TagOverrides;
  renderMode: Preferences["renderMode"];
  hideDisfluencies: boolean;
  preferredLanguage: string | null;
};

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
  const annotatorRef = useRef<RSMLAnnotator | null>(null);
  const lastValue = useRef(value);
  const readSetup = useEffectEvent(() => ({ value, settings }));
  const changed = useEffectEvent(onChange);
  const { tagOverrides, renderMode, hideDisfluencies, preferredLanguage } = settings;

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

    void import("rsml").then(({ default: Annotator }) => {
      if (cancelled) return;
      annotatorRef.current = new Annotator({
        ...vocabularyOf(tagOverrides),
        textarea,
        output,
        disableCodeMirror: readOnly,
        toolbar: false,
        alwaysShowStatus: true,
        renderMode: setup.settings.renderMode,
        hideDisfluencies: setup.settings.hideDisfluencies,
        preferredLanguage: setup.settings.preferredLanguage,
        accents: accentsOf(tagOverrides),
        onChange: (current) => {
          lastValue.current = current;
          changed(current);
        },
      });
    });

    return () => {
      cancelled = true;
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
    annotatorRef.current?.setRenderMode(renderMode);
  }, [renderMode]);

  useEffect(() => {
    annotatorRef.current?.setHideDisfluencies(hideDisfluencies);
  }, [hideDisfluencies]);

  useEffect(() => {
    annotatorRef.current?.setPreferredLanguage(preferredLanguage);
  }, [preferredLanguage]);
}
