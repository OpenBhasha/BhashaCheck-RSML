import type { TagOverrides } from "@bhashacheck/contracts";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { loadAnnotator, type RsmlAnnotator } from "@/lib/rsml";
import { vocabularyOf } from "@/lib/tagSets";

export type RsmlSettings = {
  tagOverrides: TagOverrides;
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
  const annotatorRef = useRef<RsmlAnnotator | null>(null);
  const lastValue = useRef(value);
  const readSetup = useEffectEvent(() => ({ value }));
  const changed = useEffectEvent(onChange);
  const { tagOverrides } = settings;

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
}
