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
  likesCount: number;
  commentsCount: number;
  isLiked?: boolean;
  isBookmarked?: boolean;
}

export interface FeedResponse {
  items: FeedItem[];
  total?: number;
  limit?: number;
  offset?: number;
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
    items: Array<{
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
        likes: number;
        comments: number;
        viewerHasLiked: boolean;
        viewerHasBookmarked: boolean;
      };
    }>;
    total: number;
    limit: number;
    offset: number;
  }>("/api/v1/feed", { params });

  // Transform backend response to frontend format
  return {
    items: res.data.items.map((item) => {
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
        likesCount: item.stats.likes,
        commentsCount: item.stats.comments,
        isLiked: item.stats.viewerHasLiked,
        isBookmarked: item.stats.viewerHasBookmarked,
      };
    }),
    total: res.data.total,
    limit: res.data.limit,
    offset: res.data.offset,
  };
}

export async function likeFeedItem(feedItemId: string): Promise<void> {
  await apiClient.post(`/api/v1/feed/item/${feedItemId}/like`);
}

export async function unlikeFeedItem(feedItemId: string): Promise<void> {
  await apiClient.delete(`/api/v1/feed/item/${feedItemId}/like`);
}

export async function reportFeedItem(
  feedItemId: string,
  payload: { reason: string; details?: string },
): Promise<void> {
  await apiClient.post(`/api/v1/feed/item/${feedItemId}/report`, payload);
}

// A workout's owner is addressed by alias (username) in the social routes.
const feedUserPath = (alias: string) => `/api/v1/feed/users/${encodeURIComponent(alias)}`;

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
