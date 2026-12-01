/**
 * Every cached feed page starts with this key segment, so a change that affects
 * the feed (sharing, copying, a comment) can refresh all of them at once.
 *
 * Kept outside `hooks/` for the same reason as CALENDAR_QUERY_KEY.
 */
export const FEED_QUERY_KEY = ["feed"] as const;
