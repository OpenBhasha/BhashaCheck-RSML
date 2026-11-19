declare module "rsml" {
  type TagValues = string[] | Record<string, string>;

  export type RSMLAnnotatorOptions = {
    textarea: HTMLTextAreaElement;
    output: HTMLElement;
    disableCodeMirror?: boolean;
    [category: string]: TagValues | HTMLElement | boolean | undefined;
  };

  export default class RSMLAnnotator {
    constructor(options: RSMLAnnotatorOptions);
    readonly opts: { languages: Record<string, string> };
    destroy(): void;
    setValue(value: string): void;
    getValue(): string;
    undo(): void;
    redo(): void;
  }
}
