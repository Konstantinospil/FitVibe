import {
  findBillboardAthlete,
  listBillboardPerformances,
  type BillboardWindow,
} from "./feed.billboard.repository.js";
import {
  findUserBookmarkedSessions,
  findUserNoddedFeedItems,
  getFeedItemStats,
} from "./feed.interactions.repository.js";
import { findFollowedAmong } from "./feed.social.repository.js";
import type { FeedListResult } from "./feed.discovery.service.js";
import { FEED_BILLBOARD_DEFAULT_LIMIT } from "./feed.schemas.js";

type FeedListItem = FeedListResult["items"][number];

export interface BillboardResult {
  period: { start: string; end: string };
  /** Shared performances ranked by nods received this month (ADR-053). */
  performances: Array<FeedListItem & { rank: number; periodNods: number }>;
  /** The athlete whose public performances received the most nods this month. */
  athleteOfMonth: null | {
    user: { id: string; username: string; displayName: string };
    periodNods: number;
  };
}

/** The calendar month containing `now`, in UTC, as a half-open window. */
export function calendarMonthWindow(now: Date): BillboardWindow {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end };
}

export async function getBillboard(
  viewerId: string,
  options: { limit?: number; now?: Date } = {},
): Promise<BillboardResult> {
  const window = calendarMonthWindow(options.now ?? new Date());
  const limit = options.limit ?? FEED_BILLBOARD_DEFAULT_LIMIT;

  const [rows, athlete] = await Promise.all([
    listBillboardPerformances(window, viewerId, limit),
    findBillboardAthlete(window, viewerId),
  ]);

  const feedItemIds = rows.map((row) => row.feed_item_id);
  const [stats, nodded, bookmarked, followed] = await Promise.all([
    getFeedItemStats(feedItemIds),
    findUserNoddedFeedItems(viewerId, feedItemIds),
    findUserBookmarkedSessions(
      viewerId,
      rows.map((row) => row.session_id),
    ),
    findFollowedAmong(
      viewerId,
      rows.map((row) => row.owner_id),
    ),
  ]);

  return {
    period: { start: window.start.toISOString(), end: window.end.toISOString() },
    performances: rows.map((row, index) => ({
      rank: index + 1,
      periodNods: Number(row.period_nods),
      feedItemId: row.feed_item_id,
      ownerId: row.owner_id,
      ownerUsername: row.owner_username,
      ownerDisplayName: row.owner_display_name,
      visibility: row.visibility,
      publishedAt: row.published_at,
      session: {
        id: row.session_id,
        title: row.session_title,
        completedAt: row.session_completed_at,
        points: row.session_points,
      },
      stats: {
        nods: stats.get(row.feed_item_id)?.nods ?? 0,
        comments: stats.get(row.feed_item_id)?.comments ?? 0,
        viewerHasNodded: nodded.has(row.feed_item_id),
        viewerHasBookmarked: bookmarked.has(row.session_id),
        viewerFollowsOwner: followed.has(row.owner_id),
      },
    })),
    athleteOfMonth: athlete
      ? {
          user: {
            id: athlete.user_id,
            username: athlete.username,
            displayName: athlete.display_name,
          },
          periodNods: Number(athlete.period_nods),
        }
      : null,
  };
}
