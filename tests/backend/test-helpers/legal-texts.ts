import fs from "node:fs";
import path from "node:path";
import type {
  LegalDocumentType,
  SupportedLegalLanguage,
} from "../../../apps/backend/src/modules/legal/legal.registry.js";

const IMPORT = path.resolve(__dirname, "../../../apps/backend/src/db/fixtures/legal-texts");

/** The texts that the database starts with, per language. */
export const startingLegalTexts = (documentType: LegalDocumentType) =>
  JSON.parse(fs.readFileSync(path.join(IMPORT, `${documentType}.json`), "utf8")) as Record<
    SupportedLegalLanguage,
    Record<string, unknown>
  >;
