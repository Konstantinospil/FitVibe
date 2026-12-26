import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { whereNoBlockBetween } from "../common/visibility.query.js";

const FEED_ITEMS_TABLE = "feed_items";
const SESSIONS_TABLE = "sessions";
const USERS_TABLE = "users";
const PROFILES_TABLE = "profiles";
const FOLLOWERS_TABLE = "followers";
const FEED_NODS_TABLE = "feed_nods";
const SESSION_EXERCISES_TABLE = "session_exercises";

export type FeedScope = "public" | "me" | "following";
export type FeedSort = "date" | "popularity" | "relevance";

export interface FeedQueryOptions {
  viewerId?: string | null;
  scope: FeedScope;
  limit?: number;
  offset?: number;
  searchQuery?: string | null;
  sort?: FeedSort;
}

export interface FeedItemWithSessionRow {
  feed_item_id: string;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  visibility: string;
  published_at: string | null;
  session_id: string | null;
  session_title: string | null;
  session_completed_at: string | null;
  session_points: number | null;
}

/** The search text as it is compared, or null when there is nothing to search for. */
const searchText = (searchQuery?: string | null): string | null =>
  searchQuery?.trim().toLowerCase() || null;

/**
 * Keeps shared workouts whose title, exercises or athlete match the text (US-3.1-AC02).
 * Exercises are checked with EXISTS: a join would repeat a workout for each of its exercises.
 */
function whereMatchesSearch(query: Knex.QueryBuilder, searchQuery?: string | null): void {
  const text = searchText(searchQuery);
  if (!text) {
    return;
  }
  const searchTerm = `%${text}%`;
  query.where((builder) => {
    builder
      .whereRaw(`LOWER(${SESSIONS_TABLE}.title) LIKE ?`, [searchTerm])
      .orWhereRaw(`LOWER(${PROFILES_TABLE}.alias) LIKE ?`, [searchTerm])
      .orWhereRaw(`LOWER(${USERS_TABLE}.display_name) LIKE ?`, [searchTerm])
      .orWhereExists((exercises) => {
        exercises
          .select(`${SESSION_EXERCISES_TABLE}.id`)
          .from(SESSION_EXERCISES_TABLE)
          .whereRaw(`${SESSION_EXERCISES_TABLE}.session_id = ${SESSIONS_TABLE}.id`)
          .whereRaw(`LOWER(${SESSION_EXERCISES_TABLE}.exercise_name) LIKE ?`, [searchTerm]);
      });
  });
}

/** How closely a column matches, best first. NULL when it doesn't. */
const MATCH_CONDITIONS = ["= :text", "LIKE :start", "LIKE :anywhere"];
const matchRank = (column: string): string =>
  `CASE ${MATCH_CONDITIONS.map(
    (condition, rank) => `WHEN LOWER(${column}) ${condition} THEN ${rank}`,
  ).join(" ")} END`;

/**
 * Best match first (ADR-070): in the title, then in an exercise, then in the athlete's name,
 * and within each by how closely it matches. LEAST skips the places without a match.
 */
function orderByRelevance(query: Knex.QueryBuilder, text: string): void {
  const places = [
    [matchRank(`${SESSIONS_TABLE}.title`)],
    [
      `(SELECT MIN(${matchRank(`${SESSION_EXERCISES_TABLE}.exercise_name`)})
        FROM ${SESSION_EXERCISES_TABLE}
        WHERE ${SESSION_EXERCISES_TABLE}.session_id = ${SESSIONS_TABLE}.id)`,
    ],
    [matchRank(`${PROFILES_TABLE}.alias`), matchRank(`${USERS_TABLE}.display_name`)],
  ];
  const ranks = places.flatMap((columns, place) =>
    columns.map((rank) => `${place * MATCH_CONDITIONS.length} + ${rank}`),
  );
  query.orderByRaw(`LEAST(${ranks.join(", ")})`, {
    text,
    start: `${text}%`,
    anywhere: `%${text}%`,
  });
}

export async function listFeedSessions({
  viewerId,
  scope,
  limit = 20,
  offset = 0,
  searchQuery,
  sort = "date",
}: FeedQueryOptions): Promise<FeedItemWithSessionRow[]> {
  const query = db(FEED_ITEMS_TABLE)
    .leftJoin(SESSIONS_TABLE, `${SESSIONS_TABLE}.id`, `${FEED_ITEMS_TABLE}.session_id`)
    .leftJoin(USERS_TABLE, `${USERS_TABLE}.id`, `${FEED_ITEMS_TABLE}.owner_id`)
    .leftJoin(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${FEED_ITEMS_TABLE}.owner_id`);

  // Popularity sorting counts each item's nods (ADR-053).
  if (sort === "popularity") {
    query.leftJoin(FEED_NODS_TABLE, `${FEED_NODS_TABLE}.feed_item_id`, `${FEED_ITEMS_TABLE}.id`);
  }

  query
    .select<FeedItemWithSessionRow[]>([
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
    ])
    .whereNull(`${FEED_ITEMS_TABLE}.deleted_at`)
    .whereNull(`${SESSIONS_TABLE}.deleted_at`)
    .where(`${SESSIONS_TABLE}.status`, "completed");

  whereMatchesSearch(query, searchQuery);

  // Apply sorting
  if (sort === "popularity") {
    query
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
      .orderByRaw(`COUNT(${FEED_NODS_TABLE}.feed_item_id) DESC`)
      .orderBy(`${FEED_ITEMS_TABLE}.published_at`, "desc");
  } else {
    const text = sort === "relevance" ? searchText(searchQuery) : null;
    if (text) {
      orderByRelevance(query, text);
    }
    // By date, which also orders equal matches and a relevance request without a search text.
    query
      .orderBy(`${FEED_ITEMS_TABLE}.published_at`, "desc")
      .orderBy(`${FEED_ITEMS_TABLE}.created_at`, "desc");
  }

  query.limit(limit).offset(offset);

  if (viewerId) {
    whereNoBlockBetween(query, viewerId, `${FEED_ITEMS_TABLE}.owner_id`);
  }

  if (scope === "public") {
    query.where(`${SESSIONS_TABLE}.visibility`, "public");
  } else if (scope === "me") {
    if (!viewerId) {
      return [];
    }
    query.where(`${FEED_ITEMS_TABLE}.owner_id`, viewerId);
  } else if (scope === "following") {
    if (!viewerId) {
      return [];
    }
    query.whereIn(`${FEED_ITEMS_TABLE}.owner_id`, (builder) => {
      builder.select("following_id").from(FOLLOWERS_TABLE).where({ follower_id: viewerId });
    });
    query.whereIn(`${SESSIONS_TABLE}.visibility`, ["public", "followers"]);
  }

  return query;
}

export async function countFeedSessions({
  viewerId,
  scope,
  searchQuery,
}: {
  viewerId?: string | null;
  scope: FeedScope;
  searchQuery?: string | null;
}): Promise<number> {
  const query = db(FEED_ITEMS_TABLE)
    .leftJoin(SESSIONS_TABLE, `${SESSIONS_TABLE}.id`, `${FEED_ITEMS_TABLE}.session_id`)
    .leftJoin(USERS_TABLE, `${USERS_TABLE}.id`, `${FEED_ITEMS_TABLE}.owner_id`)
    .leftJoin(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${FEED_ITEMS_TABLE}.owner_id`);

  query
    .whereNull(`${FEED_ITEMS_TABLE}.deleted_at`)
    .whereNull(`${SESSIONS_TABLE}.deleted_at`)
    .where(`${SESSIONS_TABLE}.status`, "completed");

  whereMatchesSearch(query, searchQuery);

  if (viewerId) {
    whereNoBlockBetween(query, viewerId, `${FEED_ITEMS_TABLE}.owner_id`);
  }

  if (scope === "public") {
    query.where(`${SESSIONS_TABLE}.visibility`, "public");
  } else if (scope === "me") {
    if (!viewerId) {
      return 0;
    }
    query.where(`${FEED_ITEMS_TABLE}.owner_id`, viewerId);
  } else if (scope === "following") {
    if (!viewerId) {
      return 0;
    }
    query.whereIn(`${FEED_ITEMS_TABLE}.owner_id`, (builder) => {
      builder.select("following_id").from(FOLLOWERS_TABLE).where({ follower_id: viewerId });
    });
    query.whereIn(`${SESSIONS_TABLE}.visibility`, ["public", "followers"]);
  }

  const result = await query
    .countDistinct(`${FEED_ITEMS_TABLE}.id as count`)
    .first<{ count: string | number }>();

  if (!result) {
    return 0;
  }

  return typeof result.count === "string" ? parseInt(result.count, 10) : result.count;
}
