import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { latestAdultBirthDate } from "../users/users.age-policy.js";

/**
 * Query filters for "may this viewer see another athlete's content" (ADR-055).
 * Every list of other athletes' sessions, performances or workouts builds its
 * visibility from these, so a rule change lands in one place.
 */

const USER_BLOCKS_TABLE = "user_blocks";
const BLOCK_ALIAS = "visibility_blocks";

/**
 * No block in either direction between the viewer and the account whose id is
 * in `ownerColumn` (a qualified column such as `feed_items.owner_id`). The
 * column is always a constant of the calling repository, never user input.
 */
export function whereNoBlockBetween<T extends Knex.QueryBuilder>(
  query: T,
  viewerId: string,
  ownerColumn: string,
): T {
  query.whereNotExists(
    db(`${USER_BLOCKS_TABLE} as ${BLOCK_ALIAS}`)
      .select(1)
      .where((pair) => {
        pair
          .where((viewerBlocked) => {
            viewerBlocked
              .where(`${BLOCK_ALIAS}.blocker_id`, viewerId)
              .whereRaw(`${BLOCK_ALIAS}.blocked_id = ${ownerColumn}`);
          })
          .orWhere((ownerBlocked) => {
            ownerBlocked
              .where(`${BLOCK_ALIAS}.blocked_id`, viewerId)
              .whereRaw(`${BLOCK_ALIAS}.blocker_id = ${ownerColumn}`);
          });
      }),
  );
  return query;
}

/**
 * The owning account, joined as `usersTable` (a table name or alias), is active
 * and not deleted: content of suspended or deleted accounts is never shown.
 */
export function whereActiveAccount<T extends Knex.QueryBuilder>(query: T, usersTable: string): T {
  query.where(`${usersTable}.status`, "active").whereNull(`${usersTable}.deleted_at`);
  return query;
}

/**
 * The owning account, whose profile is joined as `profilesTable`, is an adult
 * today (FR-017): what a restricted account shared earlier is hidden at read time.
 */
export function whereAdultAccount<T extends Knex.QueryBuilder>(query: T, profilesTable: string): T {
  query.where(`${profilesTable}.date_of_birth`, "<=", latestAdultBirthDate());
  return query;
}
