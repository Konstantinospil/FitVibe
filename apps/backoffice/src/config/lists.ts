/** Shared settings for the backoffice's paged, filterable lists. */
export const BACKOFFICE_LIST_CONFIG = {
  /**
   * Rows per page. For Translations this counts keys; the server accepts up to
   * TRANSLATION_KEY_PAGE_LIMITS.max per request (ADR-047).
   */
  pageSize: 50,
  /** Pause after the last keystroke before a text filter queries the server. */
  filterDebounceMs: 300,
  /**
   * Rows fetched for one key's edit dialog: every language version, deleted ones
   * included. Matches the server's largest GET /translations page.
   */
  translationEditRowLimit: 1000,
} as const;
