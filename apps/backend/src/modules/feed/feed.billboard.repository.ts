import type { Knex } from "knex";
import { db } from "../../db/connection.js";

const FEED_NODS_TABLE = "feed_nods";
const FEED_ITEMS_TABLE = "feed_items";
const SESSIONS_TABLE = "sessions";
const USERS_TABLE = "users";
const PROFILES_TABLE = "profiles";
const USER_BLOCKS_TABLE = "user_blocks";

/** A half-open period: `start <= created_at < end`. */
export interface BillboardWindow {
  start: Date;
  end: Date;
}

export interface BillboardPerformanceRow {
  feed_item_id: string;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  visibility: string;
  published_at: string | null;
  session_id: string;
  session_title: string | null;
  session_completed_at: string | null;
  session_points: number | null;
  period_nods: string | number;
  last_nod_at: string;
}

export interface BillboardAthleteRow {
  user_id: string;
  username: string;
  display_name: string;
  period_nods: string | number;
  last_nod_at: string;
}

/**
 * Nods given in the window to performances that count for the Billboard
 * (ADR-053): currently shared publicly, completed, not deleted, owned by an active
 * account, with no block between viewer and owner. Nods an athlete gave to their
 * own performance never count.
 */
function eligibleNods(window: BillboardWindow, viewerId: string | null): Knex.QueryBuilder {
  const query = db(FEED_NODS_TABLE)
    .join(FEED_ITEMS_TABLE, `${FEED_ITEMS_TABLE}.id`, `${FEED_NODS_TABLE}.feed_item_id`)
    .join(SESSIONS_TABLE, `${SESSIONS_TABLE}.id`, `${FEED_ITEMS_TABLE}.session_id`)
    .join(USERS_TABLE, `${USERS_TABLE}.id`, `${FEED_ITEMS_TABLE}.owner_id`)
    .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${FEED_ITEMS_TABLE}.owner_id`)
    .where(`${FEED_NODS_TABLE}.created_at`, ">=", window.start)
    .andWhere(`${FEED_NODS_TABLE}.created_at`, "<", window.end)
    .whereRaw(`${FEED_NODS_TABLE}.user_id <> ${FEED_ITEMS_TABLE}.owner_id`)
    .whereNull(`${FEED_ITEMS_TABLE}.deleted_at`)
    .whereNull(`${SESSIONS_TABLE}.deleted_at`)
    .where(`${SESSIONS_TABLE}.status`, "completed")
    .where(`${SESSIONS_TABLE}.visibility`, "public")
    .where(`${USERS_TABLE}.status`, "active")
    .whereNull(`${USERS_TABLE}.deleted_at`);

  if (viewerId) {
    query.whereNotExists(
      db(USER_BLOCKS_TABLE)
        .select(1)
        .where(`${USER_BLOCKS_TABLE}.blocker_id`, viewerId)
        .whereRaw(`${USER_BLOCKS_TABLE}.blocked_id = ${FEED_ITEMS_TABLE}.owner_id`),
    );
    query.whereNotExists(
      db(USER_BLOCKS_TABLE)
        .select(1)
        .where(`${USER_BLOCKS_TABLE}.blocked_id`, viewerId)
        .whereRaw(`${USER_BLOCKS_TABLE}.blocker_id = ${FEED_ITEMS_TABLE}.owner_id`),
    );
  }

  return query;
}

/**
 * Performances ranked by nods received in the window: more nods first, then the
 * one that reached its count first (earlier latest nod), then the feed item id.
 */
export async function listBillboardPerformances(
  window: BillboardWindow,
  viewerId: string | null,
  limit: number,
): Promise<BillboardPerformanceRow[]> {
  return eligibleNods(window, viewerId)
    .select<BillboardPerformanceRow[]>([
      `${FEED_ITEMS_TABLE}.id as feed_item_id`,
      `${FEED_ITEMS_TABLE}.owner_id`,
      `${PROFILES_TABLE}.alias as owner_username`,
      `${USERS_TABLE}.display_name as owner_display_name`,
      `${SESSIONS_TABLE}.visibility`,
      `${FEED_ITEMS_TABLE}.published_at`,
      `${SESSIONS_TABLE}.id as session_id`,
      `${SESSIONS_TABLE}.title as session_title`,
      `${SESSIONS_TABLE}.completed_at as session_completed_at`,
      `${SESSIONS_TABLE}.points as session_points`,
      db.raw(`COUNT(*) as period_nods`),
      db.raw(`MAX(${FEED_NODS_TABLE}.created_at) as last_nod_at`),
    ])
    .groupBy([
      `${FEED_ITEMS_TABLE}.id`,
      `${FEED_ITEMS_TABLE}.owner_id`,
      `${PROFILES_TABLE}.alias`,
      `${USERS_TABLE}.display_name`,
      `${SESSIONS_TABLE}.visibility`,
      `${FEED_ITEMS_TABLE}.published_at`,
      `${SESSIONS_TABLE}.id`,
      `${SESSIONS_TABLE}.title`,
      `${SESSIONS_TABLE}.completed_at`,
      `${SESSIONS_TABLE}.points`,
    ])
    .orderByRaw("COUNT(*) DESC")
    .orderByRaw(`MAX(${FEED_NODS_TABLE}.created_at) ASC`)
    .orderBy(`${FEED_ITEMS_TABLE}.id`, "asc")
    .limit(limit);
}

/** The athlete whose eligible performances received the most nods in the window. */
export async function findBillboardAthlete(
  window: BillboardWindow,
  viewerId: string | null,
): Promise<BillboardAthleteRow | undefined> {
  const rows = (await eligibleNods(window, viewerId)
    .select<BillboardAthleteRow[]>([
      `${FEED_ITEMS_TABLE}.owner_id as user_id`,
      `${PROFILES_TABLE}.alias as username`,
      `${USERS_TABLE}.display_name`,
      db.raw(`COUNT(*) as period_nods`),
      db.raw(`MAX(${FEED_NODS_TABLE}.created_at) as last_nod_at`),
    ])
    .groupBy([
      `${FEED_ITEMS_TABLE}.owner_id`,
      `${PROFILES_TABLE}.alias`,
      `${USERS_TABLE}.display_name`,
    ])
    .orderByRaw("COUNT(*) DESC")
    .orderByRaw(`MAX(${FEED_NODS_TABLE}.created_at) ASC`)
    .orderBy(`${FEED_ITEMS_TABLE}.owner_id`, "asc")
    .limit(1)) as BillboardAthleteRow[];
  return rows[0];
}
