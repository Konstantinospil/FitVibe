import { z } from "zod";

/** Longest comment on a shared workout (US-3.4); the app shows the same limit. */
export const FEED_COMMENT_MAX_LENGTH = 500;
/** Comments one request returns when the client doesn't ask for a number, and at most. */
export const FEED_COMMENT_PAGE_DEFAULT_LIMIT = 50;
export const FEED_COMMENT_PAGE_MAX_LIMIT = 200;
/** Followers or followed athletes on one page (US-3.5). */
export const FEED_FOLLOW_PAGE_DEFAULT_LIMIT = 20;
export const FEED_FOLLOW_PAGE_MAX_LIMIT = 100;
/** Blocked athletes on one page (US-3.10). */
export const FEED_BLOCK_PAGE_DEFAULT_LIMIT = 20;
export const FEED_BLOCK_PAGE_MAX_LIMIT = 100;
/** Bookmarked workouts on one page (US-3.3). */
export const FEED_BOOKMARK_PAGE_DEFAULT_LIMIT = 50;
export const FEED_BOOKMARK_PAGE_MAX_LIMIT = 100;
/** Longest report reason and optional details (US-3.7). */
export const FEED_REPORT_REASON_MAX_LENGTH = 200;
export const FEED_REPORT_DETAILS_MAX_LENGTH = 500;
/** Performances on the monthly Billboard when the client doesn't ask for a number (ADR-053). */
export const FEED_BILLBOARD_DEFAULT_LIMIT = 10;
/** Most performances one Billboard request returns. */
export const FEED_BILLBOARD_MAX_LIMIT = 50;

/** Places shown on a leaderboard (ADR-048). */
export const FEED_LEADERBOARD_DEFAULT_LIMIT = 25;
export const FEED_LEADERBOARD_MAX_LIMIT = 100;

export const ReportFeedItemSchema = z.object({
  reason: z.string().min(1).max(FEED_REPORT_REASON_MAX_LENGTH),
  details: z.string().max(FEED_REPORT_DETAILS_MAX_LENGTH).optional(),
});

/** Body of POST /feed/session/:id/clone: when the copy should start (default: now). */
export const CloneFromFeedSchema = z.object({
  planned_at: z.string().datetime().optional(),
});
