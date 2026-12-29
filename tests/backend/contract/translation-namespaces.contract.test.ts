import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";
import {
  NESTED_TRANSLATION_NAMESPACES,
  TRANSLATION_NAMESPACES,
} from "../../../apps/backend/src/config/translation-namespaces.js";
import { NAMESPACES } from "../../qa/i18n-namespaces.cjs";

const ENGLISH_TEXTS = path.resolve(__dirname, "../../../apps/frontend/src/i18n/locales/en");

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
});
