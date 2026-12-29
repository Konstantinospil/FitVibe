import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { whereActiveAccount, whereNoBlockBetween } from "../common/visibility.query.js";

const USERS_TABLE = "users";
const PROFILES_TABLE = "profiles";
const FOLLOWERS_TABLE = "followers";
const USER_BLOCKS_TABLE = "user_blocks";

type FollowerLinkRow = {
  follower_id: string;
  following_id: string;
};

/** `followers`: who follows the athlete. `following`: whom the athlete follows. */
export type FollowDirection = "followers" | "following";

export interface FollowRow {
  user_id: string;
  username: string;
  display_name: string;
  followed_at: string;
}

export interface FollowListOptions {
  userId: string;
  viewerId: string;
  direction: FollowDirection;
}

export async function isFollowing(followerId: string, followingId: string): Promise<boolean> {
  const row = await db<FollowerLinkRow>(FOLLOWERS_TABLE)
    .select("following_id")
    .where({ follower_id: followerId, following_id: followingId })
    .first();
  return Boolean(row);
}

/** Which of `userIds` the viewer follows, in one query. */
export async function findFollowedAmong(viewerId: string, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) {
    return new Set();
  }
  const rows = await db<FollowerLinkRow>(FOLLOWERS_TABLE)
    .select("following_id")
    .where({ follower_id: viewerId })
    .whereIn("following_id", [...new Set(userIds)]);
  return new Set(rows.map((row) => row.following_id));
}

export async function deleteFollower(followerId: string, followingId: string): Promise<number> {
  return db(FOLLOWERS_TABLE).where({ follower_id: followerId, following_id: followingId }).del();
}

/**
 * Follows and blocks between the same two athletes run one after the other, so a
 * follow sent at the same moment can't outlive the block.
 */
async function lockAthletePair(trx: Knex.Transaction, userA: string, userB: string) {
  const [first, second] = [userA, userB].sort();
  await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", [
    `fitvibe:athlete-pair:${first}:${second}`,
  ]);
}

/** Follows the athlete, or returns false when a block stands between the two. */
export async function followUnlessBlocked(
  followerId: string,
  followingId: string,
): Promise<boolean> {
  return db.transaction(async (trx) => {
    await lockAthletePair(trx, followerId, followingId);
    if (await hasBlockRelation(followerId, followingId, trx)) {
      return false;
    }
    await upsertFollower(followerId, followingId, trx);
    return true;
  });
}

export async function upsertFollower(
  followerId: string,
  followingId: string,
  executor: Knex = db,
): Promise<boolean> {
  const insertQuery = executor<FollowerLinkRow>(FOLLOWERS_TABLE)
    .insert({
      follower_id: followerId,
      following_id: followingId,
    })
    .onConflict(["follower_id", "following_id"])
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

/** One side of an athlete's follows, without inactive accounts or ones the viewer has a block with. */
function visibleFollows({ userId, viewerId, direction }: FollowListOptions) {
  const [own, other] =
    direction === "followers" ? ["following_id", "follower_id"] : ["follower_id", "following_id"];
  const query = db(FOLLOWERS_TABLE)
    .join(USERS_TABLE, `${USERS_TABLE}.id`, `${FOLLOWERS_TABLE}.${other}`)
    .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${USERS_TABLE}.id`)
    .where({ [`${FOLLOWERS_TABLE}.${own}`]: userId });
  whereActiveAccount(query, USERS_TABLE);
  return whereNoBlockBetween(query, viewerId, `${USERS_TABLE}.id`);
}

export async function listFollows(
  options: FollowListOptions,
  { limit, offset }: { limit: number; offset: number },
): Promise<FollowRow[]> {
  return visibleFollows(options)
    .select<FollowRow[]>([
      `${USERS_TABLE}.id as user_id`,
      `${PROFILES_TABLE}.alias as username`,
      `${USERS_TABLE}.display_name`,
      `${FOLLOWERS_TABLE}.created_at as followed_at`,
    ])
    .orderBy(`${FOLLOWERS_TABLE}.created_at`, "desc")
    .orderBy(`${USERS_TABLE}.id`)
    .limit(limit)
    .offset(offset);
}

export async function countFollows(options: FollowListOptions): Promise<number> {
  const row = await visibleFollows(options).count<{ count: string | number }[]>("* as count");
  return Number(row[0]?.count ?? 0);
}

export async function hasBlockRelation(
  userA: string,
  userB: string,
  executor: Knex = db,
): Promise<boolean> {
  const row = await executor<{ blocker_id: string; blocked_id: string }>(USER_BLOCKS_TABLE)
    .select("blocker_id")
    .whereIn("blocker_id", [userA, userB])
    .whereIn("blocked_id", [userA, userB])
    .first();
  return Boolean(row);
}

/** Blocks the athlete and ends the follows between the two, in both directions (ADR-074). */
export async function insertBlock(blockerId: string, blockedId: string): Promise<void> {
  await db.transaction(async (trx) => {
    await lockAthletePair(trx, blockerId, blockedId);
    await trx(USER_BLOCKS_TABLE)
      .insert({ blocker_id: blockerId, blocked_id: blockedId })
      .onConflict(["blocker_id", "blocked_id"])
      .ignore();
    await trx(FOLLOWERS_TABLE)
      .where({ follower_id: blockerId, following_id: blockedId })
      .orWhere({ follower_id: blockedId, following_id: blockerId })
      .del();
  });
}

export async function deleteBlock(blockerId: string, blockedId: string): Promise<number> {
  return db(USER_BLOCKS_TABLE).where({ blocker_id: blockerId, blocked_id: blockedId }).del();
}

export interface BlockRow {
  user_id: string;
  username: string;
  display_name: string;
  blocked_at: string;
}

/** Whom the athlete blocked, newest first. Suspended accounts stay in it, so they can be unblocked. */
export async function listBlocks(
  blockerId: string,
  { limit, offset }: { limit: number; offset: number },
): Promise<{ rows: BlockRow[]; total: number }> {
  const blocks = () =>
    db(USER_BLOCKS_TABLE)
      .join(USERS_TABLE, `${USERS_TABLE}.id`, `${USER_BLOCKS_TABLE}.blocked_id`)
      .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${USERS_TABLE}.id`)
      .where({ [`${USER_BLOCKS_TABLE}.blocker_id`]: blockerId });
  const [rows, countRow] = await Promise.all([
    blocks()
      .select<BlockRow[]>([
        `${USERS_TABLE}.id as user_id`,
        `${PROFILES_TABLE}.alias as username`,
        `${USERS_TABLE}.display_name`,
        `${USER_BLOCKS_TABLE}.created_at as blocked_at`,
      ])
      .orderBy(`${USER_BLOCKS_TABLE}.created_at`, "desc")
      .orderBy(`${USERS_TABLE}.id`)
      .limit(limit)
      .offset(offset),
    blocks().count<{ count: string | number }[]>("* as count"),
  ]);
  return { rows, total: Number(countRow[0]?.count ?? 0) };
}
