/**
 * Which legal documents have a strings bundle of their own, and how to fetch it.
 *
 * Unpublished (legacy) legal documents render from the translation strings. The
 * Terms and Privacy documents are long and only their own pages read them, so
 * each has its own bundle (`terms.json`, `privacy.json`). The cookie policy ships
 * with the app strings (`cookie.json`), which every page already has.
 *
 * Kept free of i18next and app state so code that runs before the app loads can
 * start a download; `i18n/config` registers the same module, so the browser
 * fetches each bundle once.
 */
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
