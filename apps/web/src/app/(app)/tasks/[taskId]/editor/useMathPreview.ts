import { type RefObject, useEffect } from "react";

type MathJax = {
  startup: { promise: Promise<void> };
  typesetPromise: (elements: Element[]) => Promise<void>;
  typesetClear: () => void;
};

const SCRIPT_URL = "/mathjax/mathjax/tex-svg.js";

// Speech, menu and explorer stay off: they put formulas in the Tab order used for segments.
const CONFIG = {
  loader: { paths: { mathjax: "/mathjax/mathjax", fonts: "/mathjax" } },
  tex: {
    inlineMath: [["$", "$"]],
    displayMath: [["$$", "$$"]],
    processEscapes: true,
  },
  options: {
    enableMenu: false,
    enableEnrichment: false,
    enableSpeech: false,
    enableBraille: false,
    enableExplorer: false,
    menuOptions: {
      settings: {
        enrich: false,
        speech: false,
        braille: false,
        inTabOrder: false,
        assistiveMml: true,
      },
    },
  },
  a11y: { speech: false, braille: false },
  startup: { typeset: false },
};

let loading: Promise<MathJax | null> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function loadMathJax(): Promise<MathJax | null> {
  loading ??= new Promise((resolve) => {
    const host = window as unknown as { MathJax: unknown };
    host.MathJax = CONFIG;
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onload = () => {
      const mathJax = host.MathJax as MathJax;
      void mathJax.startup.promise.then(
        () => resolve(mathJax),
        () => resolve(null),
      );
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      resolve(null);
    };
    document.head.append(script);
  });
  return loading;
}

function typeset(pane: HTMLElement): void {
  const spans = [...pane.querySelectorAll<HTMLElement>(".rsml-normalized")].filter(
    (span) => !span.dataset.math && span.textContent.includes("$"),
  );
  if (spans.length === 0) return;
  for (const span of spans) span.dataset.math = "queued";
  queue = queue
    .then(async () => {
      const mathJax = await loadMathJax();
      const attached = spans.filter((span) => span.isConnected);
      if (!mathJax || attached.length === 0) return;
      await mathJax.typesetPromise(attached);
      mathJax.typesetClear();
    })
    .catch(() => undefined);
}

export function useMathPreview(outputRef: RefObject<HTMLDivElement | null>, live: boolean): void {
  useEffect(() => {
    const pane = outputRef.current;
    if (!live || !pane) return;
    const observer = new MutationObserver(() => typeset(pane));
    observer.observe(pane, { childList: true, subtree: true });
    typeset(pane);
    return () => observer.disconnect();
  }, [outputRef, live]);
}
