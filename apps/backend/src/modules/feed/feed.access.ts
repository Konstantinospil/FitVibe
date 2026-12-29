import { HttpError } from "../../utils/http.js";
import { FEED_REPORT_DETAILS_MAX_LENGTH, FEED_REPORT_REASON_MAX_LENGTH } from "./feed.schemas.js";
import { getRuntimeAppSetting } from "../system/app-settings.runtime.js";
import {
  findFeedItemById,
  findSessionById,
  getFeedItemStats,
  hasBlockRelation,
  hasBookmark,
  isFollowing,
  type FeedItemStats,
  type SessionRow,
} from "./feed.repository.js";

export async function loadFeedItemOrThrow(feedItemId: string) {
  const feedItem = await findFeedItemById(feedItemId);
  if (!feedItem) {
    throw new HttpError(404, "E.FEED.ITEM_NOT_FOUND", "FEED_ITEM_NOT_FOUND");
  }
  return feedItem;
}

export async function ensureFeedInteractionAllowed(
  actorId: string,
  ownerId: string,
  visibility: string,
  sessionId?: string | null,
) {
  if (sessionId) {
    const session = await loadSessionOrThrow(sessionId);
    await ensureSessionInteractionAllowed(actorId, session);
    return;
  }

  if (await hasBlockRelation(actorId, ownerId)) {
    throw new HttpError(403, "E.FEED.BLOCKED", "FEED_BLOCKED");
  }
  if (ownerId === actorId || visibility === "public") {
    return;
  }
  if (visibility === "followers" && (await isFollowing(actorId, ownerId))) {
    return;
  }
  throw new HttpError(403, "E.FEED.NOT_PUBLIC", "FEED_NOT_PUBLIC");
}

/**
 * A performance is visible to an athlete when its session is completed and shared
 * publicly, or to followers and the athlete follows its owner, and no block
 * stands between them (ADR-053). Unlike other interactions, a bookmark doesn't
 * keep a performance visible once it stops being shared.
 */
export async function ensurePerformanceVisible(
  actorId: string,
  ownerId: string,
  sessionId: string | null,
): Promise<void> {
  const session = sessionId ? await findSessionById(sessionId) : undefined;
  if (!session || session.status !== "completed") {
    throw new HttpError(404, "E.FEED.ITEM_NOT_FOUND", "FEED_ITEM_NOT_FOUND");
  }
  if (await hasBlockRelation(actorId, ownerId)) {
    throw new HttpError(403, "E.FEED.BLOCKED", "FEED_BLOCKED");
  }
  if (session.visibility === "public") {
    return;
  }
  if (session.visibility === "followers" && (await isFollowing(actorId, ownerId))) {
    return;
  }
  throw new HttpError(403, "E.FEED.NOT_PUBLIC", "FEED_NOT_PUBLIC");
}

export async function loadSessionOrThrow(sessionId: string) {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new HttpError(404, "E.FEED.SESSION_NOT_FOUND", "FEED_SESSION_NOT_FOUND");
  }
  return session;
}

export async function ensureSessionInteractionAllowed(actorId: string, session: SessionRow) {
  if (await hasBlockRelation(actorId, session.owner_id)) {
    throw new HttpError(403, "E.FEED.BLOCKED", "FEED_BLOCKED");
  }
  if (session.owner_id === actorId) {
    return;
  }
  if (await hasBookmark(session.id, actorId)) {
    return;
  }
  if (session.visibility === "public") {
    return;
  }
  if (session.visibility === "followers" && (await isFollowing(actorId, session.owner_id))) {
    return;
  }
  throw new HttpError(403, "E.FEED.NOT_PUBLIC", "Session is not visible to this user");
}

export function loadModerationBlocklist(): string[] {
  return getRuntimeAppSetting<string[]>("moderation.feed_blocked_keywords").map((word) =>
    word.toLowerCase(),
  );
}

export async function fetchStatsForFeedItem(
  feedItemId: string,
  viewerId: string,
): Promise<FeedItemStats> {
  const map = await getFeedItemStats([feedItemId], viewerId);
  return map.get(feedItemId) ?? { nods: 0, comments: 0 };
}

export function normalizeReason(input: string) {
  const trimmed = (input ?? "").trim();
  if (trimmed.length === 0) {
    throw new HttpError(400, "E.FEED.REPORT_REASON_REQUIRED", "FEED_REPORT_REASON_REQUIRED");
  }
  if (trimmed.length > FEED_REPORT_REASON_MAX_LENGTH) {
    throw new HttpError(422, "E.FEED.REPORT_REASON_TOO_LONG", "FEED_REPORT_REASON_TOO_LONG");
  }
  return trimmed;
}

export function sanitizeDetails(details?: string | null) {
  if (!details) {
    return null;
  }
  const trimmed = details.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.slice(0, FEED_REPORT_DETAILS_MAX_LENGTH);
}
