/** Root of the share link queries, so one invalidation refreshes them all. */
export const SHARE_LINKS_QUERY_KEY = ["share-links"] as const;

/** Share links and blocked athletes (ADR-071). */
export const SOCIAL_PATH = "/social";

/** The page that opens a link. */
export const SHARED_WORKOUT_PATH = "/shared";

/**
 * The address to send someone. The token comes after `#`, because browsers never
 * send that part to a server, so no log keeps it.
 */
export const shareLinkUrl = (token: string) =>
  `${window.location.origin}${SHARED_WORKOUT_PATH}#${token}`;
