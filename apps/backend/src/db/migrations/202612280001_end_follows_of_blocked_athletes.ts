import type { Knex } from "knex";

/**
 * ADR-074: a block ends the follows between the two athletes, in both directions.
 * Before, it only hid them, so they would come back after unblocking.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    DELETE FROM followers f
    USING user_blocks b
    WHERE (f.follower_id = b.blocker_id AND f.following_id = b.blocked_id)
       OR (f.follower_id = b.blocked_id AND f.following_id = b.blocker_id)
  `);
}

/** The ended follows are gone; nothing in the schema changed. */
export async function down(): Promise<void> {}
