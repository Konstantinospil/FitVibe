import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";
import {
  NESTED_TRANSLATION_NAMESPACES,
  TRANSLATION_NAMESPACES,
} from "../../../apps/backend/src/config/translation-namespaces.js";
import {
  LEGAL_DOCUMENT_TYPES,
  SUPPORTED_LEGAL_LANGUAGES,
} from "../../../apps/backend/src/modules/legal/legal.registry.js";
import { listPassages } from "../../../apps/backend/src/modules/legal/legal.texts.js";
import { startingLegalTexts } from "../test-helpers/legal-texts.js";
import { NAMESPACES } from "../../qa/i18n-namespaces.cjs";

const LOCALES = path.resolve(__dirname, "../../../apps/frontend/src/i18n/locales");
const BACKEND = path.resolve(__dirname, "../../../apps/backend/src");
/** Shorter texts, such as a name of a column, may also be a label in the app. */
const SENTENCE_LENGTH = 40;
const ENGLISH_TEXTS = path.join(LOCALES, "en");

describe("translation namespaces", () => {
  it("are the same for the backend and the QA scripts", () => {
    expect(TRANSLATION_NAMESPACES).toEqual(NAMESPACES);
  });

  it("are exactly the text files, so none goes without the language checks", () => {
    const files = fs.readdirSync(ENGLISH_TEXTS).map((file) => path.basename(file, ".json"));
    // A copy of the sign-in page's texts from the other files.
    expect(files.filter((file) => file !== "minimal-login-common").sort()).toEqual(
      [...TRANSLATION_NAMESPACES].sort(),
    );
  });

  it("are nested under their own name, except common and auth", () => {
    expect(NESTED_TRANSLATION_NAMESPACES).toEqual(
      NAMESPACES.filter((namespace) => !["common", "auth"].includes(namespace)),
    );
  });

  it("hold no legal document, whose text lives in the database alone (ADR-088)", () => {
    const passages = LEGAL_DOCUMENT_TYPES.flatMap((documentType) =>
      Object.values(startingLegalTexts(documentType)).flatMap((content) =>
        Object.entries(content)
          .filter(([key]) => /^(intro|section\d+|categories)$/.test(key))
          .flatMap(([, section]) => listPassages(section))
          .map(({ value }) => value)
          .filter((value) => value.length > SENTENCE_LENGTH),
      ),
    );
    const texts = SUPPORTED_LEGAL_LANGUAGES.flatMap((language) =>
      fs
        .readdirSync(path.join(LOCALES, language))
        .flatMap((file) =>
          listPassages(JSON.parse(fs.readFileSync(path.join(LOCALES, language, file), "utf8"))),
        )
        .map(({ value }) => value),
    );
    expect(passages.length).toBeGreaterThan(SENTENCE_LENGTH);
    expect(passages.filter((passage) => texts.includes(passage))).toEqual([]);
  });

  it("leave the starting text of the legal documents to the import alone", () => {
    const readers = fs
      .readdirSync(BACKEND, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".ts"))
      .filter((file) => fs.readFileSync(path.join(BACKEND, file), "utf8").includes("legal-texts"));
    expect(readers).toEqual([path.join("db", "legal-text-import.ts")]);
  });
});
