import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { CATEGORIES, defaultVocabulary, VocabularyError, addEntry } from "@bhashacheck/rsml-format";
import { describe, expect, it } from "vitest";

type Library = {
  tagCategories: () => string[];
  getDefaultTagset: () => Record<string, unknown>;
};

function installedLibrary(): Library {
  const webRequire = createRequire(path.resolve(import.meta.dirname, "../../../web/package.json"));
  const exports = { exports: {} as Library };
  vm.runInNewContext(readFileSync(webRequire.resolve("rsml"), "utf8"), {
    module: exports,
    console,
  });
  return exports.exports;
}

describe("vocabulary", () => {
  it("has the categories and defaults of the installed rsml library", () => {
    const library = installedLibrary();
    expect(CATEGORIES).toEqual(library.tagCategories());
    expect(defaultVocabulary()).toEqual(library.getDefaultTagset());
  });

  it("refuses a tag that another family already owns", () => {
    const vocabulary = defaultVocabulary();
    expect(() => addEntry(vocabulary, "isolatedOther", "@laughter")).toThrow(VocabularyError);
    expect(() => addEntry(vocabulary, "hesitations", "@bad name")).toThrow(VocabularyError);
  });

  it("stores language codes in lower case and entity codes as given", () => {
    const vocabulary = defaultVocabulary();
    addEntry(vocabulary, "languages", "FR", "French");
    addEntry(vocabulary, "entities", "Chem", "Chemical");
    expect(vocabulary.languages.fr).toBe("French");
    expect(vocabulary.entities.Chem).toBe("Chemical");
  });
});
