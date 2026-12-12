import type { Vocabulary } from "@bhashacheck/rsml-format";
import { RSML_VERSION } from "@bhashacheck/contracts";

export type RsmlAnnotator = {
  destroy: () => void;
  setValue: (value: string) => void;
  getValue: () => string;
};

type AnnotatorClass = new (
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
