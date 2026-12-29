/**
 * Strings that only some pages read, each in a bundle of its own, and how to
 * fetch them. The app strings (`common.json`) are downloaded by every page, so a
 * long section that belongs to one page costs all the others start-up time.
 *
 * - The Terms and Privacy pages: the labels of their consent buttons. The document
 *   itself always comes from the server (ADR-080). The cookie policy ships with the app strings (`cookie.json`), which
 *   every page already has.
 * - Settings, Insights, the live workout, badges (also on the Dashboard), points
 *   history, share links (Social, the shared workout, a workout's page) and the
 *   consent to daily tracking (Journal, Settings): loaded together with their page
 *   (`withPageStrings` in `routes/ProtectedRoutes`). Anything else that shows one of
 *   their keys must load the bundle first; `pageStringsUsage.test.ts` checks that.
 *
 * - Progress photos: loaded with the measurements panel (`loadMeasurementsPanel`).
 *
 * A bundle's file name is its top-level key. Kept free of i18next and app state so
 * `main.tsx` can start a download before the app mounts; `i18n/config` registers
 * the same module, so the browser fetches each bundle once.
 */
import { normalizePath } from "../routes/protectedPageLoaders";
import { detectLanguage } from "./language";

export type LegalDocumentType = "terms" | "privacy" | "cookie";
type LegalStringsDocument = Exclude<LegalDocumentType, "cookie">;
export type PageStrings =
  | LegalStringsDocument
  | "settings"
  | "insightsSurface"
  | "liveWorkout"
  | "badges"
  | "social"
  | "trackingConsent"
  | "progressPhotos"
  | "pointsHistory"
  | "correctWorkout";

type StringsModule = { default: Record<string, unknown> };

const PAGE_STRINGS: Readonly<Record<PageStrings, (language: string) => Promise<StringsModule>>> = {
  terms: (language) => import(`./locales/${language}/terms.json`) as Promise<StringsModule>,
  privacy: (language) => import(`./locales/${language}/privacy.json`) as Promise<StringsModule>,
  settings: (language) => import(`./locales/${language}/settings.json`) as Promise<StringsModule>,
  insightsSurface: (language) =>
    import(`./locales/${language}/insightsSurface.json`) as Promise<StringsModule>,
  liveWorkout: (language) =>
    import(`./locales/${language}/liveWorkout.json`) as Promise<StringsModule>,
  badges: (language) => import(`./locales/${language}/badges.json`) as Promise<StringsModule>,
  social: (language) => import(`./locales/${language}/social.json`) as Promise<StringsModule>,
  trackingConsent: (language) =>
    import(`./locales/${language}/trackingConsent.json`) as Promise<StringsModule>,
  progressPhotos: (language) =>
    import(`./locales/${language}/progressPhotos.json`) as Promise<StringsModule>,
  pointsHistory: (language) =>
    import(`./locales/${language}/pointsHistory.json`) as Promise<StringsModule>,
  correctWorkout: (language) =>
    import(`./locales/${language}/correctWorkout.json`) as Promise<StringsModule>,
};

export function hasOwnLegalStrings(
  documentType: LegalDocumentType,
): documentType is LegalStringsDocument {
  return documentType in PAGE_STRINGS;
}

export function loadPageStrings(page: PageStrings, language: string): Promise<StringsModule> {
  return PAGE_STRINGS[page](language);
}

const PAGE_STRINGS_BY_PATH: ReadonlyArray<{ pattern: RegExp; page: PageStrings }> = [
  { pattern: /^\/terms$/, page: "terms" },
  { pattern: /^\/privacy$/, page: "privacy" },
  { pattern: /^\/settings$/, page: "settings" },
  { pattern: /^\/insights$/, page: "insightsSurface" },
  { pattern: /^\/(dashboard|badges)$/, page: "badges" },
  { pattern: /^\/(social|shared|sessions\/[^/]+)$/, page: "social" },
  { pattern: /^\/sessions\/[^/]+\/correct$/, page: "correctWorkout" },
  { pattern: /^\/points$/, page: "pointsHistory" },
  { pattern: /^\/(journal|settings)$/, page: "trackingConsent" },
  { pattern: /^\/start(\/[^/]+)?$/, page: "liveWorkout" },
];

/**
 * Starts the strings bundles of the page at `pathname`, in the start-up language.
 * The page only asks for it once it mounts; it then gets the same module without a
 * second download (issue 634).
 */
export function prefetchPageStrings(pathname: string): void {
  const path = normalizePath(pathname);
  for (const { page } of PAGE_STRINGS_BY_PATH.filter(({ pattern }) => pattern.test(path))) {
    void loadPageStrings(page, detectLanguage()).catch(() => undefined);
  }
}
