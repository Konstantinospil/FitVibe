import type { Knex } from "knex";

/**
 * Two opt-ins, both off for every existing athlete:
 * - `users.show_on_leaderboard` (ADR-048): appear on leaderboards to others.
 * - `user_vibeform_preferences.use_body_measurements` (issue 271): let height and
 *   weight shape the Vibeform. Without it the form stays neutral.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("users", (table) => {
    table.boolean("show_on_leaderboard").notNullable().defaultTo(false);
  });
  await knex.schema.alterTable("user_vibeform_preferences", (table) => {
    table.boolean("use_body_measurements").notNullable().defaultTo(false);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("user_vibeform_preferences", (table) => {
    table.dropColumn("use_body_measurements");
  });
  await knex.schema.alterTable("users", (table) => {
    table.dropColumn("show_on_leaderboard");
  });
}
