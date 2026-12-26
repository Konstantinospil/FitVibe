import { HttpError } from "../../utils/http.js";
import type { FeedScope, FeedSort } from "./feed.repository.js";
import { listFeedSessions, countFeedSessions, getLeaderboardRows } from "./feed.repository.js";
import { toFeedListItems, type FeedListItem } from "./feed.items.js";
import type { LeaderboardPeriod, LeaderboardScope } from "./feed.leaderboard.repository.js";
import { FEED_LEADERBOARD_DEFAULT_LIMIT } from "./feed.schemas.js";

export interface FeedListResult {
  items: FeedListItem[];
  total: number;
  limit: number;
  offset: number;
}

export async function getFeed({
  viewerId,
  scope = "public",
  limit,
  offset,
  searchQuery,
  sort,
}: {
  viewerId?: string | null;
  scope?: FeedScope;
  limit?: number;
  offset?: number;
  searchQuery?: string | null;
  sort?: FeedSort;
}): Promise<FeedListResult> {
  const normalizedScope: FeedScope = scope === "me" || scope === "following" ? scope : "public";

  if ((normalizedScope === "me" || normalizedScope === "following") && !viewerId) {
    throw new HttpError(401, "E.FEED.AUTH_REQUIRED", "FEED_AUTH_REQUIRED");
  }

  const normalizedLimit = limit ?? 20;
  const normalizedOffset = offset ?? 0;

  // Get total count and items in parallel
  const [total, rows] = await Promise.all([
    countFeedSessions({
      viewerId,
      scope: normalizedScope,
      searchQuery,
    }),
    listFeedSessions({
      viewerId,
      scope: normalizedScope,
      limit: normalizedLimit,
      offset: normalizedOffset,
      searchQuery,
      sort,
    }),
  ]);

  return {
    items: await toFeedListItems(viewerId, rows),
    total,
    limit: normalizedLimit,
    offset: normalizedOffset,
  };
}

export interface LeaderboardEntry {
  rank: number;
  user: { id: string; username: string; displayName: string };
  points: number;
  badges: number;
}

export interface LeaderboardResult {
  leaderboard: LeaderboardEntry[];
  /** The viewer's own place, or null without points in the period. Only they see it. */
  viewer: LeaderboardEntry | null;
}

/** An opt-in points leaderboard for the current week or month (ADR-048, ADR-062). */
export async function getLeaderboard(
  viewerId: string,
  options: { scope?: LeaderboardScope; period?: LeaderboardPeriod; limit?: number } = {},
): Promise<LeaderboardResult> {
  const limit = options.limit ?? FEED_LEADERBOARD_DEFAULT_LIMIT;
  const rows = await getLeaderboardRows({
    viewerId,
    period: options.period ?? "week",
    scope: options.scope ?? "global",
    limit,
  });
  const entries = rows.map((row) => ({
    rank: Number(row.rank),
    user: { id: row.user_id, username: row.username, displayName: row.display_name },
    points: Number(row.points),
    badges: Number(row.badges_count),
  }));

  return {
    leaderboard: entries.slice(0, limit),
    viewer: entries.find((entry) => entry.user.id === viewerId) ?? null,
  };
}
