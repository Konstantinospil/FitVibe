"use strict";

/**
 * The app's text files in apps/frontend/src/i18n/locales/<language>. The backend keeps
 * the same list in apps/backend/src/config/translation-namespaces.ts; the contract test
 * translation-namespaces.contract.test.ts compares the two.
 */
const NAMESPACES = [
  "common",
  "auth",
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
];

module.exports = { NAMESPACES };
