import { z } from "zod";

/** Longest comment on a shared workout (US-3.4); the app shows the same limit. */
export const FEED_COMMENT_MAX_LENGTH = 500;
/** Longest report reason and optional details (US-3.7). */
export const FEED_REPORT_REASON_MAX_LENGTH = 200;
export const FEED_REPORT_DETAILS_MAX_LENGTH = 500;

export const ReportFeedItemSchema = z.object({
  reason: z.string().min(1).max(FEED_REPORT_REASON_MAX_LENGTH),
  details: z.string().max(FEED_REPORT_DETAILS_MAX_LENGTH).optional(),
});

/** Body of POST /feed/session/:id/clone: when the copy should start (default: now). */
export const CloneFromFeedSchema = z.object({
  planned_at: z.string().datetime().optional(),
});
