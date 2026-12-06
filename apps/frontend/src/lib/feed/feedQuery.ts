/**
 * Every cached piece of Home's feed (recent, the Billboard, a workout's comments)
 * starts with this key, so a change that affects the feed (sharing, a
 * bookmark, a comment, a nod) can refresh all of it at once.
 *
 * Kept outside `hooks/` for the same reason as CALENDAR_QUERY_KEY.
 */
export const FEED_QUERY_KEY = ["home", "feed"] as const;
