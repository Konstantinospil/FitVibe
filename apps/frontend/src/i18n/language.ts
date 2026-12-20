/**
 * The app's languages and the one a page load starts in.
 *
 * Free of i18next so code that runs before the app loads (the route prefetch in
 * `routes/protectedPageLoaders`) picks the same language as `i18n/config`.
 */
export type SupportedLanguage = "en" | "de" | "fr" | "es" | "el";

export const FALLBACK_LANGUAGE: SupportedLanguage = "en";

/** Where the last language used in this browser is kept. */
export const LANGUAGE_STORAGE_KEY = "fitvibe:language";

export const isSupportedLanguage = (value: string | null | undefined): value is SupportedLanguage =>
  value === "en" || value === "de" || value === "fr" || value === "es" || value === "el";

/** The last language used in this browser, else the browser's, else English. */
export const detectLanguage = (): SupportedLanguage => {
  if (typeof window === "undefined") {
    return FALLBACK_LANGUAGE;
  }

  const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  if (isSupportedLanguage(stored)) {
    return stored;
  }

  const browser = window.navigator?.language?.slice(0, 2);
  if (isSupportedLanguage(browser)) {
    return browser;
  }

  return FALLBACK_LANGUAGE;
};
