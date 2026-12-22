import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { whereActiveAccount, whereNoBlockBetween } from "../common/visibility.query.js";

const POINTS_TABLE = "user_points";
const USERS_TABLE = "users";
const PROFILES_TABLE = "profiles";
const BADGES_TABLE = "badges";
const FOLLOWERS_TABLE = "followers";

export type LeaderboardPeriod = "week" | "month";
export type LeaderboardScope = "global" | "friends";

export interface LeaderboardRow {
  user_id: string;
  username: string;
  display_name: string;
  points: string | number;
  rank: string | number;
  badges_count: string | number;
}

/**
 * Athletes the viewer may see ranked (ADR-048): active accounts that opted in,
 * limited to those they follow for `friends`, plus always the viewer. Applied
 * when the board is read, so a settings change takes effect at once.
 */
function rankedAthletes(viewerId: string, scope: LeaderboardScope): Knex.QueryBuilder {
  const query = db(USERS_TABLE)
    .join(PROFILES_TABLE, `${PROFILES_TABLE}.user_id`, `${USERS_TABLE}.id`)
    .select(
      `${USERS_TABLE}.id as user_id`,
      `${PROFILES_TABLE}.alias as username`,
      `${USERS_TABLE}.display_name`,
    )
    .where((eligible) => {
      eligible.where(`${USERS_TABLE}.id`, viewerId).orWhere((other) => {
        other.where(`${USERS_TABLE}.show_on_leaderboard`, true);
        if (scope === "friends") {
          other.whereIn(`${USERS_TABLE}.id`, (followed) => {
            followed.select("following_id").from(FOLLOWERS_TABLE).where({ follower_id: viewerId });
          });
        }
      });
    });
  whereActiveAccount(query, USERS_TABLE);
  return whereNoBlockBetween(query, viewerId, `${USERS_TABLE}.id`);
}

/**
 * The current calendar week's or month's points (UTC), read from `user_points`
 * (ADR-062). Returns the first `limit` places and, wherever they stand, the viewer.
 */
export async function getLeaderboardRows({
  viewerId,
  period,
  scope,
  limit,
}: {
  viewerId: string;
  period: LeaderboardPeriod;
  scope: LeaderboardScope;
  limit: number;
}): Promise<LeaderboardRow[]> {
  const periodPoints = db(POINTS_TABLE)
    .select("user_id")
    .sum({ points: "points" })
    .whereRaw("awarded_at >= date_trunc(?, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'", [period])
    .groupBy("user_id");

  const ranked = db
    .select("athletes.*", "period_points.points")
    .select(db.raw("RANK() OVER (ORDER BY period_points.points DESC) AS rank"))
    .from(rankedAthletes(viewerId, scope).as("athletes"))
    .join(periodPoints.as("period_points"), "period_points.user_id", "athletes.user_id")
    .where("period_points.points", ">", 0);

  const badgeCount = db(BADGES_TABLE)
    .count("*")
    .whereRaw(`${BADGES_TABLE}.user_id = ranked.user_id`)
    .as("badges_count");

  return db
    .select<LeaderboardRow[]>("ranked.*", badgeCount)
    .from(ranked.as("ranked"))
    .where("ranked.rank", "<=", limit)
    .orWhere("ranked.user_id", viewerId)
    .orderBy([{ column: "ranked.rank" }, { column: "ranked.username" }]);
}
