import type { TagOverrides } from "@bhashacheck/contracts";
import type RSMLAnnotator from "rsml";
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

export function useRsmlEditor({
  enabled,
  readOnly,
  hostRef,
  outputRef,
  value,
  tagOverrides,
  onChange,
  onLanguages,
}: {
  enabled: boolean;
  readOnly: boolean;
  hostRef: RefObject<HTMLDivElement | null>;
  outputRef: RefObject<HTMLDivElement | null>;
  value: string;
  tagOverrides: TagOverrides;
  onChange: (value: string) => void;
  onLanguages: (languages: Record<string, string>) => void;
}): void {
  const annotatorRef = useRef<RSMLAnnotator | null>(null);
  const lastValue = useRef(value);
  const readSetup = useEffectEvent(() => ({ value, tagOverrides }));
  const changed = useEffectEvent(onChange);
  const reportLanguages = useEffectEvent(onLanguages);

  useLayoutEffect(() => {
    const host = hostRef.current;
    const output = outputRef.current;
    if (!enabled || !host || !output) return;
    let cancelled = false;
    let observer: MutationObserver | null = null;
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
      const annotator = new Annotator({
        ...setup.tagOverrides,
        textarea,
        output,
        disableCodeMirror: readOnly,
      });
      annotatorRef.current = annotator;
      reportLanguages(annotator.opts.languages);
      observer = new MutationObserver(() => {
        const current = annotator.getValue();
        if (current === lastValue.current) return;
        lastValue.current = current;
        changed(current);
      });
      observer.observe(output, { childList: true, subtree: true, characterData: true });
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      annotatorRef.current?.destroy();
      annotatorRef.current = null;
      textarea.remove();
      output.replaceChildren();
    };
  }, [enabled, readOnly, hostRef, outputRef]);

  useEffect(() => {
    const annotator = annotatorRef.current;
    if (!annotator || value === lastValue.current) return;
    lastValue.current = value;
    annotator.setValue(value);
  }, [value]);
}
