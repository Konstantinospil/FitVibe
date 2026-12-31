import * as fs from "node:fs";
import * as path from "node:path";
import {
  getLegalDocumentDefinition,
  getLegalLanguageDefinition,
  type LegalDocumentType,
  type SupportedLegalLanguage,
} from "./legal.registry.js";

/** The text that came with the app. Drafts start from it. */
export function loadAuthoringDocument(
  documentType: LegalDocumentType,
  language: SupportedLegalLanguage,
): Record<string, unknown> | null {
  const { filename } = getLegalDocumentDefinition(documentType);
  const { directory } = getLegalLanguageDefinition(language);
  const candidates = [
    path.resolve(process.cwd(), "legal-authoring-locales", directory, filename),
    path.resolve(process.cwd(), "apps", "frontend", "src", "i18n", "locales", directory, filename),
    path.resolve(process.cwd(), "..", "frontend", "src", "i18n", "locales", directory, filename),
  ];

  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) {
        continue;
      }
      const parsed = JSON.parse(fs.readFileSync(candidate, "utf8")) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try the next candidate. Publication will fail if no source is available.
    }
  }
  return null;
}
