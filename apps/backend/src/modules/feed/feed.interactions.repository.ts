import { db } from "../../db/connection.js";
import { whereActiveAccount, whereNoBlockBetween } from "../common/visibility.query.js";
import type { FeedItemWithSessionRow } from "./feed.discovery.repository.js";

const FEED_ITEMS_TABLE = "feed_items";
const SESSIONS_TABLE = "sessions";
const USERS_TABLE = "users";
const PROFILES_TABLE = "profiles";
const FEED_NODS_TABLE = "feed_nods";
const SESSION_BOOKMARKS_TABLE = "session_bookmarks";
const FEED_COMMENTS_TABLE = "feed_comments";
const FEED_REPORTS_TABLE = "feed_reports";

/** Records one athlete's nod on a shared performance (ADR-053); a repeat changes nothing. */
export async function upsertFeedNod(feedItemId: string, userId: string): Promise<boolean> {
  const insertQuery = db(FEED_NODS_TABLE)
    .insert({
      feed_item_id: feedItemId,
      user_id: userId,
    })
    .onConflict(["feed_item_id", "user_id"])
    .ignore();
  const result = await insertQuery;
  if (Array.isArray(result)) {
    return result.length > 0;
  }
  if (typeof result === "number") {
    return result > 0;
  }
  return true;
}

export async function deleteFeedNod(feedItemId: string, userId: string): Promise<number> {
  return db(FEED_NODS_TABLE).where({ feed_item_id: feedItemId, user_id: userId }).del();
}

export interface FeedItemStats {
  nods: number;
  comments: number;
}

/** Nods and comments per item; comments as the viewer sees them, so without blocked athletes'. */
export async function getFeedItemStats(
  feedItemIds: string[],
  viewerId?: string,
): Promise<Map<string, FeedItemStats>> {
  const map = new Map<string, FeedItemStats>();
  if (feedItemIds.length === 0) {
    return map;
  }
  for (const id of feedItemIds) {
    map.set(id, { nods: 0, comments: 0 });
  }
  const nodRows = await db(FEED_NODS_TABLE)
    .whereIn("feed_item_id", feedItemIds)
    .groupBy("feed_item_id")
    .select<{ feed_item_id: string; count: string | number }[]>([
      "feed_item_id",
      db.raw("COUNT(*) as count"),
    ]);
  for (const row of nodRows) {
    const stats = map.get(row.feed_item_id);
    if (stats) {
      stats.nods = Number(row.count ?? 0);
    }
  }
  const visibleComments = db(FEED_COMMENTS_TABLE)
    .whereIn("feed_item_id", feedItemIds)
    .whereNull("deleted_at");
  if (viewerId) {
    whereNoBlockBetween(visibleComments, viewerId, `${FEED_COMMENTS_TABLE}.user_id`);
  }
  const commentRows = await visibleComments
    .groupBy("feed_item_id")
    .select<{ feed_item_id: string; count: string | number }[]>([
      "feed_item_id",
      db.raw("COUNT(*) as count"),
    ]);
  for (const row of commentRows) {
    const stats = map.get(row.feed_item_id);
    if (stats) {
      stats.comments = Number(row.count ?? 0);
    }
  }
  return map;
}

export async function findUserNoddedFeedItems(
  userId: string,
  feedItemIds: string[],
): Promise<Set<string>> {
  if (!userId || feedItemIds.length === 0) {
    return new Set();
  }
  const rows = await db(FEED_NODS_TABLE)
    .where({ user_id: userId })
    .whereIn("feed_item_id", feedItemIds)
    .select<{ feed_item_id: string }[]>("feed_item_id");
  return new Set(rows.map((row) => row.feed_item_id));
}

export async function upsertBookmark(sessionId: string, userId: string): Promise<boolean> {
  const insertQuery = db(SESSION_BOOKMARKS_TABLE)
    .insert({
      session_id: sessionId,
      user_id: userId,
    })
    .onConflict(["session_id", "user_id"])
    .ignore();
  const result = await insertQuery;
  if (Array.isArray(result)) {
    return result.length > 0;
  }
  if (typeof result === "number") {
    return result > 0;
  }
  return true;
}

export async function deleteBookmark(sessionId: string, userId: string): Promise<number> {
  return db(SESSION_BOOKMARKS_TABLE).where({ session_id: sessionId, user_id: userId }).del();
}

export async function hasBookmark(sessionId: string, userId: string): Promise<boolean> {
  const row = await db<{ session_id: string; user_id: string }>(SESSION_BOOKMARKS_TABLE)
    .select("session_id")
    .where({ session_id: sessionId, user_id: userId })
    .first();
  return Boolean(row);
}

export async function findUserBookmarkedSessions(
  userId: string,
  sessionIds: string[],
): Promise<Set<string>> {
  if (!userId || sessionIds.length === 0) {
    return new Set();
  }
  const rows = await db(SESSION_BOOKMARKS_TABLE)
    .where({ user_id: userId })
    .whereIn("session_id", sessionIds)
    .select<{ session_id: string }[]>("session_id");
  return new Set(rows.map((row) => row.session_id));
}

/** A bookmarked workout; without a feed item once its owner stopped sharing it (ADR-010). */
export type BookmarkRow = Omit<FeedItemWithSessionRow, "feed_item_id"> & {
  feed_item_id: string | null;
  bookmarked_at: string;
};

/**
 * The athlete's bookmarks that still grant access (ADR-010): a later visibility
 * change keeps them; deletion, a block or an inactive owner ends them.
 */
function accessibleBookmarks(userId: string) {
  const query = db(SESSION_BOOKMARKS_TABLE)
    .join(SESSIONS_TABLE, `${SESSIONS_TABLE}.id`, `${SESSION_BOOKMARKS_TABLE}.session_id`)
    .join(USERS_TABLE, `${USERS_TABLE}.id`, `${SESSIONS_TABLE}.owner_id`)
    .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${SESSIONS_TABLE}.owner_id`)
    .where({ [`${SESSION_BOOKMARKS_TABLE}.user_id`]: userId })
    .whereNull(`${SESSIONS_TABLE}.deleted_at`);
  whereActiveAccount(query, USERS_TABLE);
  return whereNoBlockBetween(query, userId, `${SESSIONS_TABLE}.owner_id`);
}

export async function listBookmarkedSessions(
  userId: string,
  { limit, offset }: { limit: number; offset: number },
): Promise<BookmarkRow[]> {
  return accessibleBookmarks(userId)
    .leftJoin(FEED_ITEMS_TABLE, function joinActiveFeedItem() {
      this.on(
        `${FEED_ITEMS_TABLE}.session_id`,
        "=",
        `${SESSION_BOOKMARKS_TABLE}.session_id`,
      ).andOnNull(`${FEED_ITEMS_TABLE}.deleted_at`);
    })
    .select<BookmarkRow[]>([
      `${FEED_ITEMS_TABLE}.id as feed_item_id`,
      `${SESSIONS_TABLE}.owner_id`,
      `${PROFILES_TABLE}.alias as owner_username`,
      `${USERS_TABLE}.display_name as owner_display_name`,
      `${SESSIONS_TABLE}.visibility`,
      `${FEED_ITEMS_TABLE}.published_at`,
      `${SESSIONS_TABLE}.id as session_id`,
      `${SESSIONS_TABLE}.title as session_title`,
      `${SESSIONS_TABLE}.completed_at as session_completed_at`,
      `${SESSIONS_TABLE}.points as session_points`,
      `${SESSION_BOOKMARKS_TABLE}.created_at as bookmarked_at`,
    ])
    .orderBy(`${SESSION_BOOKMARKS_TABLE}.created_at`, "desc")
    .orderBy(`${SESSION_BOOKMARKS_TABLE}.session_id`)
    .limit(limit)
    .offset(offset);
}

export async function countBookmarkedSessions(userId: string): Promise<number> {
  const row = await accessibleBookmarks(userId).count<{ count: string | number }[]>("* as count");
  return Number(row[0]?.count ?? 0);
}

export interface CommentRow {
  id: string;
  feed_item_id: string;
  user_id: string;
  username: string;
  display_name: string;
  body: string;
  created_at: string;
  edited_at: string | null;
}

/** Oldest first; without comments of athletes the viewer has a block with (ADR-074). */
export async function listCommentsForFeedItem(
  feedItemId: string,
  { limit = 50, offset = 0, viewerId }: { limit?: number; offset?: number; viewerId?: string } = {},
): Promise<CommentRow[]> {
  const query = db(FEED_COMMENTS_TABLE)
    .join(USERS_TABLE, `${USERS_TABLE}.id`, `${FEED_COMMENTS_TABLE}.user_id`)
    .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${FEED_COMMENTS_TABLE}.user_id`)
    .select<CommentRow[]>([
      `${FEED_COMMENTS_TABLE}.id`,
      `${FEED_COMMENTS_TABLE}.feed_item_id`,
      `${FEED_COMMENTS_TABLE}.user_id`,
      `${PROFILES_TABLE}.alias as username`,
      `${USERS_TABLE}.display_name`,
      `${FEED_COMMENTS_TABLE}.body`,
      `${FEED_COMMENTS_TABLE}.created_at`,
      `${FEED_COMMENTS_TABLE}.edited_at`,
    ])
    .where({ [`${FEED_COMMENTS_TABLE}.feed_item_id`]: feedItemId })
    .whereNull(`${FEED_COMMENTS_TABLE}.deleted_at`)
    .orderBy(`${FEED_COMMENTS_TABLE}.created_at`, "asc")
    .limit(limit)
    .offset(offset);
  return viewerId ? whereNoBlockBetween(query, viewerId, `${FEED_COMMENTS_TABLE}.user_id`) : query;
}

export interface InsertCommentInput {
  feedItemId: string;
  userId: string;
  body: string;
  parentId?: string | null;
}

export async function insertComment({
  feedItemId,
  userId,
  body,
  parentId = null,
}: InsertCommentInput) {
  const [row] = await db(FEED_COMMENTS_TABLE)
    .insert({
      feed_item_id: feedItemId,
      user_id: userId,
      parent_id: parentId,
      body,
    })
    .returning<CommentRow[]>(["id", "feed_item_id", "user_id", "body", "created_at", "edited_at"]);
  return row;
}

export interface FeedCommentRecord {
  id: string;
  feed_item_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
}

export async function findCommentById(commentId: string): Promise<FeedCommentRecord | undefined> {
  return db<FeedCommentRecord>(FEED_COMMENTS_TABLE).select("*").where({ id: commentId }).first();
}

export async function getCommentWithAuthor(commentId: string): Promise<CommentRow | undefined> {
  return db(FEED_COMMENTS_TABLE)
    .join(USERS_TABLE, `${USERS_TABLE}.id`, `${FEED_COMMENTS_TABLE}.user_id`)
    .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${FEED_COMMENTS_TABLE}.user_id`)
    .select<CommentRow[]>([
      `${FEED_COMMENTS_TABLE}.id`,
      `${FEED_COMMENTS_TABLE}.feed_item_id`,
      `${FEED_COMMENTS_TABLE}.user_id`,
      `${PROFILES_TABLE}.alias as username`,
      `${USERS_TABLE}.display_name`,
      `${FEED_COMMENTS_TABLE}.body`,
      `${FEED_COMMENTS_TABLE}.created_at`,
      `${FEED_COMMENTS_TABLE}.edited_at`,
    ])
    .where({ [`${FEED_COMMENTS_TABLE}.id`]: commentId })
    .whereNull(`${FEED_COMMENTS_TABLE}.deleted_at`)
    .first();
}

export async function softDeleteComment(commentId: string): Promise<number> {
  return db(FEED_COMMENTS_TABLE)
    .where({ id: commentId })
    .update({ deleted_at: new Date().toISOString() });
}

export interface FeedReportInsert {
  reporterId: string;
  feedItemId?: string | null;
  commentId?: string | null;
  reason: string;
  details?: string | null;
}

export async function insertFeedReport({
  reporterId,
  feedItemId = null,
  commentId = null,
  reason,
  details = null,
}: FeedReportInsert) {
  return db(FEED_REPORTS_TABLE).insert({
    reporter_id: reporterId,
    feed_item_id: feedItemId,
    comment_id: commentId,
    reason,
    details,
  });
}
