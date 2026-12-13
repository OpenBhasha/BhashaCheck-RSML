import type { Vocabulary } from "@bhashacheck/rsml-format";
import { RSML_VERSION } from "@bhashacheck/contracts";

export type RsmlIssue = { start: number; end: number; message: string };

type RsmlIssues = { errors: RsmlIssue[]; warnings: RsmlIssue[] };

export type RsmlCompletionApply = (
  view: {
    state: { doc: { length: number; sliceString: (from: number, to: number) => string } };
    dispatch: (spec: {
      changes: { from: number; to: number; insert: string };
      selection: { anchor: number };
      userEvent: string;
    }) => void;
  },
  completion: unknown,
  from: number,
  to: number,
) => void;

type RsmlCompletion = {
  label: string;
  detail?: string;
  apply: RsmlCompletionApply;
  boost?: number;
};

type RsmlCompleter = (context: {
  matchBefore: (pattern: RegExp) => { text: string } | null;
}) => { from: number; options: RsmlCompletion[] } | null;

export type RsmlAnnotator = {
  _cmComplete?: RsmlCompleter;
  destroy: () => void;
  setValue: (value: string) => void;
  getValue: () => string;
  _findIssues?: (text: string) => Partial<RsmlIssues>;
};

export type AnnotatorClass = new (
  options: Partial<Vocabulary> & {
    textarea: HTMLTextAreaElement;
    output: HTMLElement;
    disableCodeMirror?: boolean;
  },
) => RsmlAnnotator;

const SCRIPT_URL = `/rsml/rsml.js?v=${RSML_VERSION}`;

let loading: Promise<AnnotatorClass> | null = null;

export function loadAnnotator(): Promise<AnnotatorClass> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.onload = () => {
      const loaded = (window as unknown as { RSMLAnnotator?: AnnotatorClass }).RSMLAnnotator;
      if (loaded) resolve(loaded);
      else reject(new Error("The rsml script did not define RSMLAnnotator"));
    };
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("The rsml script could not be loaded"));
    };
    document.head.append(script);
  });
  return loading;
}

export type IssueHit = { id: string; count: number; first: RsmlIssue };

export type IssueHits = { errors: IssueHit[]; warnings: IssueHit[] };

function earliest(issues: RsmlIssue[]): RsmlIssue | undefined {
  return issues.reduce<RsmlIssue | undefined>(
    (first, issue) => (first && first.start <= issue.start ? first : issue),
    undefined,
  );
}

// rsml 3.5.1 has no public validator, so a detached annotator's _findIssues counts every segment (as RichSpeech does).
export function collectIssues(
  Annotator: AnnotatorClass,
  vocabulary: Partial<Vocabulary>,
  segments: readonly { id: string; rsml: string }[],
): IssueHits | null {
  let validator: RsmlAnnotator;
  try {
    validator = new Annotator({
      ...vocabulary,
      textarea: document.createElement("textarea"),
      output: document.createElement("div"),
      disableCodeMirror: true,
    });
  } catch {
    return null;
  }
  try {
    const find = validator._findIssues;
    if (typeof find !== "function") return null;
    const hits: IssueHits = { errors: [], warnings: [] };
    for (const segment of segments) {
      const found = find.call(validator, segment.rsml);
      for (const kind of ["errors", "warnings"] as const) {
        const first = earliest(found[kind] ?? []);
        if (first) hits[kind].push({ id: segment.id, count: found[kind]?.length ?? 0, first });
      }
    }
    return hits;
  } finally {
    validator.destroy();
  }
}
