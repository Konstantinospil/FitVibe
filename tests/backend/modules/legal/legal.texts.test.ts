import { LEGAL_DOCUMENT_TYPES } from "../../../../apps/backend/src/modules/legal/legal.registry.js";
import {
  listPassages,
  putInValues,
  unknownTokens,
} from "../../../../apps/backend/src/modules/legal/legal.texts.js";
import { defaultParameterValues } from "../../../../apps/backend/src/modules/parameters/parameters.registry.js";
import { startingLegalTexts } from "../../test-helpers/legal-texts.js";

const values = defaultParameterValues();
const starting = LEGAL_DOCUMENT_TYPES.flatMap((documentType) =>
  Object.entries(startingLegalTexts(documentType)).map(([language, content]) => ({
    documentType,
    language,
    content,
  })),
);

describe("legal texts (ADR-080)", () => {
  it.each([
    [15, "en", "15 minutes"],
    [120, "de", "2 Stunden"],
    [10_080, "fr", "7 jours"],
    [0, "en", "0 minutes"],
  ] as const)("writes a delay of %s minutes in %s as %s", (minutes, language, expected) => {
    const content = putInValues(
      { list: ["{{accountDeletionDelay}}"] },
      { ...values, account_deletion_delay_minutes: minutes },
      language,
    );
    // French separates the number with a non-breaking space.
    expect(JSON.stringify(content).replace(/\s/g, " ")).toBe(JSON.stringify({ list: [expected] }));
  });

  it("names unknown values and leaves them as they are", () => {
    expect(unknownTokens("{{minAgeYears}} {{ nothing }} {{}}")).toEqual(["nothing", ""]);
    expect(putInValues({ text: "{{ nothing }}" }, values, "en")).toEqual({ text: "{{ nothing }}" });
  });

  it("stays fast on a text made to slow it down", () => {
    const started = performance.now();
    expect(unknownTokens("{{".repeat(50_000) + " ".repeat(50_000))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("lists passages with their position in a list", () => {
    expect(listPassages({ a: { items: ["x", { title: "y" }] } })).toEqual([
      { path: "a.items.0", value: "x" },
      { path: "a.items.1.title", value: "y" },
    ]);
  });

  it.each(starting)("$documentType in $language quotes only values that exist", ({ content }) => {
    const texts = listPassages(content).map(({ value }) => value);
    expect(texts.flatMap(unknownTokens)).toEqual([]);
    // A contact address in a text would stay behind when the value changes.
    expect(texts.filter((text) => /[\w.]+@[\w.]+/.test(text))).toEqual([]);
  });
});
