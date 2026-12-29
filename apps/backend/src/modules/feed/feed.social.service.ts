import { HttpError } from "../../utils/http.js";
import { logger } from "../../config/logger.js";
import { insertAudit } from "../common/audit.util.js";
import { evaluateBadgesForFollow } from "../points/badges.service.js";
import {
  markGamificationStale,
  scheduleGamificationReconciliation,
} from "../points/gamification-projection.service.js";
import {
  followUnlessBlocked,
  deleteFollower,
  listFollows,
  countFollows,
  findFollowedAmong,
  insertBlock,
  deleteBlock,
  listBlocks,
  hasBlockRelation,
  isFollowing,
  type FollowDirection,
} from "./feed.repository.js";
import { findUserByUsername } from "../users/users.repository.js";
import { getPrivacySettings } from "../users/users.privacy.repository.js";

export async function followUserByAlias(
  followerId: string,
  alias: string,
): Promise<{ followingId: string }> {
  const targetUser = await findUserByUsername(alias);
  if (!targetUser) {
    throw new HttpError(404, "E.FEED.USER_NOT_FOUND", "FEED_USER_NOT_FOUND");
  }
  if (targetUser.id === followerId) {
    throw new HttpError(422, "E.FEED.CANNOT_FOLLOW_SELF", "FEED_CANNOT_FOLLOW_SELF");
  }
  if (await hasBlockRelation(followerId, targetUser.id)) {
    throw new HttpError(403, "E.FEED.BLOCKED", "FEED_BLOCKED");
  }
  // "Allow followers" off stops new follows; athletes who already follow stay.
  const privacy = await getPrivacySettings(targetUser.id);
  if (!privacy?.allowFollowers && !(await isFollowing(followerId, targetUser.id))) {
    throw new HttpError(403, "E.FEED.FOLLOW_NOT_ALLOWED", "FEED_FOLLOW_NOT_ALLOWED");
  }

  if (!(await followUnlessBlocked(followerId, targetUser.id))) {
    throw new HttpError(403, "E.FEED.BLOCKED", "FEED_BLOCKED");
  }
  try {
    await evaluateBadgesForFollow(followerId);
  } catch (error) {
    // The follow is authoritative; badges are a derived projection and must not roll it back.
    logger.error(
      { err: error, userId: followerId },
      "[feed] Follow badge evaluation failed; scheduling gamification reconciliation",
    );
    try {
      await markGamificationStale(followerId, true);
      scheduleGamificationReconciliation(followerId, undefined, true);
    } catch (reconciliationError) {
      logger.error(
        { err: reconciliationError, userId: followerId },
        "[feed] Failed to schedule gamification reconciliation after badge evaluation failure",
      );
    }
  }

  return { followingId: targetUser.id };
}

export async function unfollowUserByAlias(
  followerId: string,
  alias: string,
): Promise<{ unfollowedId: string }> {
  const targetUser = await findUserByUsername(alias);
  if (!targetUser) {
    throw new HttpError(404, "E.FEED.USER_NOT_FOUND", "FEED_USER_NOT_FOUND");
  }
  if (targetUser.id === followerId) {
    return { unfollowedId: targetUser.id };
  }

  await deleteFollower(followerId, targetUser.id);

  return { unfollowedId: targetUser.id };
}

export interface FollowListResult {
  users: Array<{
    id: string;
    username: string;
    displayName: string;
    followedAt: string;
    /** Whether the viewer follows this athlete. */
    viewerFollows: boolean;
  }>;
  total: number;
  limit: number;
  offset: number;
}

/** An athlete's followers or the athletes they follow, newest first (US-3.5-AC02). */
export async function listUserFollows(
  viewerId: string,
  alias: string,
  direction: FollowDirection,
  page: { limit: number; offset: number },
): Promise<FollowListResult> {
  const targetUser = await findUserByUsername(alias);
  if (!targetUser) {
    throw new HttpError(404, "E.FEED.USER_NOT_FOUND", "FEED_USER_NOT_FOUND");
  }
  if (targetUser.id !== viewerId && (await hasBlockRelation(viewerId, targetUser.id))) {
    throw new HttpError(403, "E.FEED.BLOCKED", "FEED_BLOCKED");
  }
  const options = { userId: targetUser.id, viewerId, direction };
  const [rows, total] = await Promise.all([listFollows(options, page), countFollows(options)]);
  const followed = await findFollowedAmong(
    viewerId,
    rows.map((row) => row.user_id),
  );
  return {
    users: rows.map((row) => ({
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      followedAt: row.followed_at,
      viewerFollows: followed.has(row.user_id),
    })),
    total,
    ...page,
  };
}

export interface BlockListResult {
  blocked: Array<{ id: string; username: string; displayName: string; blockedAt: string }>;
  total: number;
  limit: number;
  offset: number;
}

/** The athletes this athlete has blocked. Only they can read it, and nobody learns who blocked them. */
export async function listBlockedUsers(
  userId: string,
  page: { limit: number; offset: number },
): Promise<BlockListResult> {
  const { rows, total } = await listBlocks(userId, page);
  return {
    blocked: rows.map((row) => ({
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      blockedAt: row.blocked_at,
    })),
    total,
    ...page,
  };
}

export async function blockUserByAlias(
  blockerId: string,
  alias: string,
): Promise<{ blockedId: string }> {
  const target = await findUserByUsername(alias);
  if (!target) {
    throw new HttpError(404, "E.FEED.USER_NOT_FOUND", "FEED_USER_NOT_FOUND");
  }
  if (target.id === blockerId) {
    throw new HttpError(400, "E.FEED.CANNOT_BLOCK_SELF", "FEED_CANNOT_BLOCK_SELF");
  }

  await insertBlock(blockerId, target.id);

  await insertAudit({
    actorUserId: blockerId,
    entityType: "users",
    action: "feed.block",
    entityId: target.id,
  });

  return { blockedId: target.id };
}

export async function unblockUserByAlias(
  blockerId: string,
  alias: string,
): Promise<{ unblockedId: string }> {
  const target = await findUserByUsername(alias);
  if (!target) {
    throw new HttpError(404, "E.FEED.USER_NOT_FOUND", "FEED_USER_NOT_FOUND");
  }
  if (target.id === blockerId) {
    return { unblockedId: target.id };
  }

  await deleteBlock(blockerId, target.id);

  await insertAudit({
    actorUserId: blockerId,
    entityType: "users",
    action: "feed.unblock",
    entityId: target.id,
  });

  return { unblockedId: target.id };
}
