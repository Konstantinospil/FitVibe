import type { Knex } from "knex";

/**
 * ADR-083: which distance units suit an exercise, and distances with two decimals.
 *
 * - `exercises.distance_profile` mirrors DISTANCE_PROFILES (exercise.types.ts).
 *   Existing exercises get it once from their exact tags; the first match counts, so
 *   an interval sprint is `short` even if it is also tagged as a run.
 * - Whole metres lose yards: 29 yd was stored as 27 m and came back as 30 yd.
 */
const PROFILE_TAGS = [
  ["pool", ["swim"]],
  ["erg", ["row"]],
  ["short", ["sprint", "sled", "carry"]],
  ["route", ["run", "walk", "hike", "ruck", "ride", "cycle", "bike", "ski"]],
] as const;

const DISTANCE_COLUMNS = ["distance_m", "planned_distance_m"] as const;

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("exercises", (table) => {
    table.string("distance_profile", 16).nullable();
  });
  await knex.raw(`
    ALTER TABLE exercises
    ADD CONSTRAINT exercises_distance_profile_check
    CHECK (distance_profile IS NULL OR distance_profile IN ('route', 'pool', 'short', 'erg'))
  `);
  for (const [profile, tags] of PROFILE_TAGS) {
    for (const tag of tags) {
      await knex("exercises")
        .whereNull("distance_profile")
        .whereRaw("tags @> ?::jsonb", [JSON.stringify([tag])])
        .update({ distance_profile: profile });
    }
  }

  for (const column of DISTANCE_COLUMNS) {
    await knex.raw("ALTER TABLE exercise_sets ALTER COLUMN ?? TYPE numeric(12, 2)", [column]);
  }
}

export async function down(knex: Knex): Promise<void> {
  for (const column of DISTANCE_COLUMNS) {
    await knex.raw("ALTER TABLE exercise_sets ALTER COLUMN ?? TYPE integer USING ROUND(??)", [
      column,
      column,
    ]);
  }
  await knex.raw(
    "ALTER TABLE exercises DROP CONSTRAINT IF EXISTS exercises_distance_profile_check",
  );
  await knex.schema.alterTable("exercises", (table) => {
    table.dropColumn("distance_profile");
  });
}
