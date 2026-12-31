/** Files that are merged at the root of the texts, without their own name. */
const ROOT_NAMESPACES = ["common", "auth"] as const;

/** Files that hold the content of one top-level key, named after it (`pageStrings.ts`). */
export const NESTED_TRANSLATION_NAMESPACES = [
  "terms",
  "privacy",
  "cookie",
  "settings",
  "insightsSurface",
  "liveWorkout",
  "badges",
  "social",
  "pointsHistory",
  "trackingConsent",
  "progressPhotos",
  "correctWorkout",
  "exerciseLibrary",
  "legalConsent",
] as const;

/**
 * The app's text files in `apps/frontend/src/i18n/locales/<language>`. The QA
 * scripts keep the same list in `tests/qa/i18n-namespaces.cjs`; a contract test
 * compares the two.
 */
export const TRANSLATION_NAMESPACES = [
  ...ROOT_NAMESPACES,
  ...NESTED_TRANSLATION_NAMESPACES,
] as const;
