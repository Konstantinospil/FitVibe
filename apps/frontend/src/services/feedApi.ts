import { apiClient } from "./httpApi";
import type { SessionWithExercises } from "./sessionApi";

// Feed API
export interface FeedItem {
  id: string;
  feedItemId: string;
  user: {
    id: string;
    username: string;
    displayName?: string;
  };
  session: {
    id: string;
    title?: string;
    notes?: string;
    plannedAt: string;
    completedAt?: string;
    exerciseCount: number;
    totalVolume?: number;
  };
  visibility: string;
  createdAt: string;
  publishedAt: string | null;
  /** Nods the shared performance has received (ADR-053). */
  nodsCount: number;
  commentsCount: number;
  isNodded?: boolean;
  isBookmarked?: boolean;
  /** Whether the viewer follows the athlete (US-3.5). */
  isFollowing?: boolean;
}

/**
 * A shared workout as the workout dialog shows it. A bookmark outlives sharing
 * (ADR-010): without a feed item there is nothing left to nod or comment on.
 */
export type SharedWorkout = Omit<FeedItem, "feedItemId"> & { feedItemId: string | null };

/** A workout from another athlete that the viewer bookmarked (US-3.3). */
export type BookmarkedWorkout = SharedWorkout & { bookmarkedAt: string };

export interface FeedResponse {
  items: FeedItem[];
  total?: number;
  limit?: number;
  offset?: number;
}

/** One shared performance as the feed and Billboard routes return it. */
interface FeedItemPayload {
  feedItemId: string;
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

const toFeedItem = (item: FeedItemPayload): FeedItem => {
  const sourceTimestamp: string = item.publishedAt ?? item.session?.completedAt ?? "";

  return {
    id: item.feedItemId,
    feedItemId: item.feedItemId,
    user: {
      id: item.ownerId,
      username: item.ownerUsername,
      displayName: item.ownerDisplayName || undefined,
    },
    session: item.session
      ? {
          id: item.session.id,
          title: item.session.title || undefined,
          plannedAt: sourceTimestamp,
          completedAt: item.session.completedAt || undefined,
          exerciseCount: 0, // Not provided by backend, would need to fetch separately
          totalVolume: undefined,
        }
      : {
          id: "",
          plannedAt: sourceTimestamp,
          exerciseCount: 0,
        },
    visibility: item.visibility,
    createdAt: sourceTimestamp,
    publishedAt: item.publishedAt,
    nodsCount: item.stats.nods,
    commentsCount: item.stats.comments,
    isNodded: item.stats.viewerHasNodded,
    isBookmarked: item.stats.viewerHasBookmarked,
    isFollowing: item.stats.viewerFollowsOwner,
  };
};

/** One page of the athlete's bookmarked workouts, most recently bookmarked first. */
export async function listBookmarks(page: {
  limit: number;
  offset: number;
}): Promise<{ bookmarks: BookmarkedWorkout[]; total: number }> {
  const res = await apiClient.get<{
    bookmarks: Array<
      Omit<FeedItemPayload, "feedItemId"> & { feedItemId: string | null; bookmarkedAt: string }
    >;
    total: number;
  }>("/api/v1/feed/bookmarks", { params: page });
  return {
    bookmarks: res.data.bookmarks.map(({ bookmarkedAt, feedItemId, ...item }) => ({
      ...toFeedItem({ ...item, feedItemId: feedItemId ?? "" }),
      feedItemId,
      bookmarkedAt,
    })),
    total: res.data.total,
  };
}

export async function getFeed(
  params: {
    scope?: string;
    limit?: number;
    offset?: number;
    q?: string;
    sort?: "date" | "popularity" | "relevance";
  } = {},
): Promise<FeedResponse> {
  const res = await apiClient.get<{
    items: FeedItemPayload[];
    total: number;
    limit: number;
    offset: number;
  }>("/api/v1/feed", { params });

  return {
    items: res.data.items.map(toFeedItem),
    total: res.data.total,
    limit: res.data.limit,
    offset: res.data.offset,
  };
}

/** A performance on the monthly Billboard, with its rank and this month's nods. */
export interface BillboardPerformance extends FeedItem {
  rank: number;
  periodNods: number;
}

export interface Billboard {
  period: { start: string; end: string };
  performances: BillboardPerformance[];
  athleteOfMonth: null | {
    user: { id: string; username: string; displayName: string };
    periodNods: number;
  };
}

/** The monthly Home Billboard: top performances and the athlete of the month (ADR-053). */
export async function getBillboard(params: { limit?: number } = {}): Promise<Billboard> {
  const res = await apiClient.get<{
    period: { start: string; end: string };
    performances: Array<FeedItemPayload & { rank: number; periodNods: number }>;
    athleteOfMonth: Billboard["athleteOfMonth"];
  }>("/api/v1/feed/billboard", { params });

  return {
    period: res.data.period,
    performances: res.data.performances.map((item) => ({
      ...toFeedItem(item),
      rank: item.rank,
      periodNods: item.periodNods,
    })),
    athleteOfMonth: res.data.athleteOfMonth,
  };
}

/** Gives a nod to another athlete's shared performance (ADR-053). */
export async function nodFeedItem(feedItemId: string): Promise<void> {
  await apiClient.post(`/api/v1/feed/item/${feedItemId}/nod`);
}

/** Takes the athlete's nod back. */
export async function unnodFeedItem(feedItemId: string): Promise<void> {
  await apiClient.delete(`/api/v1/feed/item/${feedItemId}/nod`);
}

export async function reportFeedItem(
  feedItemId: string,
  payload: { reason: string; details?: string },
): Promise<void> {
  await apiClient.post(`/api/v1/feed/item/${feedItemId}/report`, payload);
}

export async function reportComment(commentId: string, payload: { reason: string }): Promise<void> {
  await apiClient.post(`/api/v1/feed/comments/${commentId}/report`, payload);
}

// A workout's owner is addressed by alias (username) in the social routes.
const feedUserPath = (alias: string) => `/api/v1/feed/users/${encodeURIComponent(alias)}`;

/** Someone the athlete has blocked (US-3.10). */
export interface BlockedAthlete {
  id: string;
  username: string;
  displayName: string;
  blockedAt: string;
}

export async function listBlockedAthletes(page: {
  limit: number;
  offset: number;
}): Promise<{ blocked: BlockedAthlete[]; total: number }> {
  const res = await apiClient.get<{ blocked: BlockedAthlete[]; total: number }>(
    "/api/v1/feed/blocks",
    { params: page },
  );
  return res.data;
}

export async function blockUser(alias: string): Promise<void> {
  await apiClient.post(`${feedUserPath(alias)}/block`);
}

export async function unblockUser(alias: string): Promise<void> {
  await apiClient.delete(`${feedUserPath(alias)}/block`);
}

export async function bookmarkSession(sessionId: string): Promise<void> {
  await apiClient.post(`/api/v1/feed/session/${sessionId}/bookmark`);
}

export async function unbookmarkSession(sessionId: string): Promise<void> {
  await apiClient.delete(`/api/v1/feed/session/${sessionId}/bookmark`);
}

/**
 * Copies a workout from the feed into the athlete's plan (US-3.6). The copy is
 * planned, private and credits its source; it starts at `plannedAt` (ISO date-time),
 * or now when omitted.
 */
export async function cloneSessionFromFeed(
  sessionId: string,
  plannedAt?: string,
): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/feed/session/${sessionId}/clone`,
    plannedAt ? { planned_at: plannedAt } : {},
  );
  return res.data;
}

export async function followUser(alias: string): Promise<void> {
  await apiClient.post(`${feedUserPath(alias)}/follow`);
}

export const FOLLOW_DIRECTIONS = ["following", "followers"] as const;
export type FollowDirection = (typeof FOLLOW_DIRECTIONS)[number];

export interface FollowedAthlete {
  id: string;
  username: string;
  displayName: string;
  followedAt: string;
  /** Whether the viewer follows this athlete. */
  viewerFollows: boolean;
}

/** One page of an athlete's followers, or of the athletes they follow (US-3.5). */
export async function listFollows(
  alias: string,
  direction: FollowDirection,
  page: { limit: number; offset: number },
): Promise<{ users: FollowedAthlete[]; total: number }> {
  const res = await apiClient.get<
    Partial<Record<FollowDirection, FollowedAthlete[]>> & { total: number }
  >(
    direction === "followers"
      ? `${feedUserPath(alias)}/followers`
      : `${feedUserPath(alias)}/following`,
    {
      params: page,
    },
  );
  return { users: res.data[direction] ?? [], total: res.data.total };
}

export async function unfollowUser(alias: string): Promise<void> {
  await apiClient.delete(`${feedUserPath(alias)}/follow`);
}

// Feed comments
export interface FeedComment {
  id: string;
  feedItemId: string;
  author: { id: string; username: string; displayName: string };
  body: string;
  createdAt: string;
  editedAt: string | null;
}

export async function getFeedItemComments(
  feedItemId: string,
  options?: { limit?: number; offset?: number },
): Promise<{ comments: FeedComment[] }> {
  const res = await apiClient.get<{ comments: FeedComment[] }>(
    `/api/v1/feed/item/${feedItemId}/comments`,
    { params: options },
  );
  return res.data;
}

export async function addComment(feedItemId: string, body: string): Promise<FeedComment> {
  const res = await apiClient.post<FeedComment>(`/api/v1/feed/item/${feedItemId}/comments`, {
    body,
  });
  return res.data;
}

export async function deleteComment(commentId: string): Promise<void> {
  await apiClient.delete(`/api/v1/feed/comments/${commentId}`);
}
