/**
 * Which legal documents have a strings bundle of their own, and how to fetch it.
 *
 * Unpublished (legacy) legal documents render from the translation strings. The
 * Terms and Privacy documents are long and only their own pages read them, so
 * each has its own bundle (`terms.json`, `privacy.json`). The cookie policy ships
 * with the app strings (`cookie.json`), which every page already has.
 *
 * Kept free of i18next and app state so `main.tsx` can start a download before the
 * app mounts; `i18n/config` registers the same module, so the browser fetches each
 * bundle once.
 */
import { normalizePath } from "../routes/protectedPageLoaders";
import { detectLanguage } from "./language";

export type LegalDocumentType = "terms" | "privacy" | "cookie";
export type LegalStringsDocument = Exclude<LegalDocumentType, "cookie">;

type StringsModule = { default: Record<string, unknown> };

const LEGAL_STRINGS: Readonly<
  Record<LegalStringsDocument, (language: string) => Promise<StringsModule>>
> = {
  terms: (language) => import(`./locales/${language}/terms.json`) as Promise<StringsModule>,
  privacy: (language) => import(`./locales/${language}/privacy.json`) as Promise<StringsModule>,
};

export function hasOwnLegalStrings(
  documentType: LegalDocumentType,
): documentType is LegalStringsDocument {
  return documentType in LEGAL_STRINGS;
}

export function loadLegalStrings(
  documentType: LegalStringsDocument,
  language: string,
): Promise<StringsModule> {
  return LEGAL_STRINGS[documentType](language);
}

const LEGAL_STRINGS_BY_PATH: Readonly<Record<string, LegalStringsDocument>> = {
  "/terms": "terms",
  "/privacy": "privacy",
};

/**
 * Starts the strings bundle of the legal page at `pathname`, in the start-up
 * language. An unpublished legal document renders from it, and the page only asks
 * for it once it has mounted; it then gets the same module without a second
 * download (issue 634).
 */
export function prefetchLegalStrings(pathname: string): void {
  const documentType = LEGAL_STRINGS_BY_PATH[normalizePath(pathname)];
  if (documentType) {
    void loadLegalStrings(documentType, detectLanguage()).catch(() => undefined);
  }
}
