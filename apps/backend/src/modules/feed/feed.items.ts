import {
  findFollowedAmong,
  findUserBookmarkedSessions,
  findUserNoddedFeedItems,
  getFeedItemStats,
  type FeedItemWithSessionRow,
} from "./feed.repository.js";

/** One shared performance as the feed, the Billboard and the bookmark list return it. */
export interface FeedListItem<Id extends string | null = string> {
  /** Null only for a bookmarked workout that is no longer shared (ADR-010). */
  feedItemId: Id;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  visibility: string;
  publishedAt: string | null;
  session: null | {
    id: string;
    title: string | null;
    completedAt: string | null;
    points: number | null;
  };
  stats: {
    nods: number;
    comments: number;
    viewerHasNodded: boolean;
    viewerHasBookmarked: boolean;
    viewerFollowsOwner: boolean;
  };
}

type FeedItemRow<Id extends string | null> = Omit<FeedItemWithSessionRow, "feed_item_id"> & {
  feed_item_id: Id;
};

const isPresent = (value: string | null): value is string => value !== null;

/** Adds the counts and the viewer's own nod, bookmark and follow to each row, in row order. */
export async function toFeedListItems<Id extends string | null>(
  viewerId: string | null | undefined,
  rows: Array<FeedItemRow<Id>>,
): Promise<Array<FeedListItem<Id>>> {
  const feedItemIds = rows.map((row): string | null => row.feed_item_id).filter(isPresent);
  const sessionIds = rows.map((row) => row.session_id).filter(isPresent);
  const nobody = Promise.resolve(new Set<string>());
  const [stats, nodded, bookmarked, followed] = await Promise.all([
    getFeedItemStats(feedItemIds, viewerId ?? undefined),
    viewerId ? findUserNoddedFeedItems(viewerId, feedItemIds) : nobody,
    viewerId ? findUserBookmarkedSessions(viewerId, sessionIds) : nobody,
    viewerId
      ? findFollowedAmong(
          viewerId,
          rows.map((row) => row.owner_id),
        )
      : nobody,
  ]);

  return rows.map((row) => {
    const feedItemId: string | null = row.feed_item_id;
    const counts = feedItemId === null ? undefined : stats.get(feedItemId);
    return {
      feedItemId: row.feed_item_id,
      ownerId: row.owner_id,
      ownerUsername: row.owner_username,
      ownerDisplayName: row.owner_display_name,
      visibility: row.visibility,
      publishedAt: row.published_at,
      session: row.session_id
        ? {
            id: row.session_id,
            title: row.session_title,
            completedAt: row.session_completed_at,
            points: row.session_points,
          }
        : null,
      stats: {
        nods: counts?.nods ?? 0,
        comments: counts?.comments ?? 0,
        viewerHasNodded: feedItemId !== null && nodded.has(feedItemId),
        viewerHasBookmarked: row.session_id !== null && bookmarked.has(row.session_id),
        viewerFollowsOwner: followed.has(row.owner_id),
      },
    };
  });
}
