import type { BackofficeLocale } from "../../i18n/ui";

/** The name of a language in the language of the Backoffice. */
export const languageName = (code: string, locale: BackofficeLocale): string =>
  new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;
