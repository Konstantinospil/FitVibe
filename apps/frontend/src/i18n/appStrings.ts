/**
 * The strings bundle of signed-in pages: common, auth and cookie, per language.
 *
 * Free of i18next, so the start-up module (`bootstrap.ts`) can request the same
 * chunks as `i18n/config` before the app loads. A module is downloaded once, so
 * the later request from `i18n/config` reuses the one already in flight.
 */
import type { SupportedLanguage } from "./language";

type StringsModule = { default: Record<string, unknown> };

export const loadAppStrings = (
  language: SupportedLanguage,
): Promise<[StringsModule, StringsModule, StringsModule]> =>
  Promise.all([
    import(`./locales/${language}/common.json`),
    import(`./locales/${language}/auth.json`),
    import(`./locales/${language}/cookie.json`),
  ]) as Promise<[StringsModule, StringsModule, StringsModule]>;
