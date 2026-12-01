/**
 * Page size for GET /translations/keys, counted in keys (each key carries all of
 * its active language rows). The backoffice Translations page shows one page of
 * this size at a time (ADR-047).
 */
export const TRANSLATION_KEY_PAGE_LIMITS = {
  default: 50,
  max: 100,
} as const;
