import type { Knex } from "knex";

/**
 * ADR-085 and ADR-084 §3: what an exercise is, and the one-time purge of the Library.
 *
 * All exercises, saved workouts, programs and bookmarks are deleted; the seed then
 * writes the new global exercises. Sessions stay and keep the names of their
 * exercises. Personal records go with the exercises (ON DELETE CASCADE).
 *
 * The values mirror EXERCISE_MEASURES, EXERCISE_VIBES, BODY_PARTS and EQUIPMENT in
 * modules/exercises/exercise.types.ts.
 */
const MEASURES = ["distance_duration", "duration", "repetition", "result"];
const VIBES = ["strength", "agility", "endurance", "explosivity", "intelligence", "regeneration"];
const BODY_PARTS = ["chest", "back", "shoulders", "arms", "core", "legs", "full_body"];

const PURGED_TABLES = ["programs", "workout_templates", "session_bookmarks", "exercises"] as const;

const list = (values: readonly string[]) => values.map((value) => `'${value}'`).join(", ");

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    UPDATE session_exercises AS se SET exercise_name = e.name
      FROM exercises AS e
     WHERE e.id = se.exercise_id AND se.exercise_name IS NULL
  `);
  for (const table of PURGED_TABLES) {
    await knex(table).del();
  }

  await knex.raw("DROP INDEX IF EXISTS exercises_tags_gin_idx");
  await knex.schema.alterTable("exercises", (table) => {
    table.dropColumns(
      "type_code",
      "muscle_group",
      "equipment",
      "tags",
      "met_value",
      "seconds_per_rep",
    );
  });
  await knex.schema.alterTable("exercises", (table) => {
    table.text("measure").notNullable();
    table.text("main_vibe").notNullable();
    table.text("second_vibe").nullable();
    table.text("main_body_part").nullable();
    table.text("auxiliary_body_part").nullable();
    table.specificType("equipment", "text[]").notNullable().defaultTo("{}");
  });
  await knex.raw(`
    ALTER TABLE exercises
      ADD CONSTRAINT exercises_measure_check CHECK (measure IN (${list(MEASURES)})),
      ADD CONSTRAINT exercises_main_vibe_check CHECK (main_vibe IN (${list(VIBES)})),
      ADD CONSTRAINT exercises_second_vibe_check
        CHECK (second_vibe IN (${list(VIBES)}) AND second_vibe <> main_vibe),
      ADD CONSTRAINT exercises_main_body_part_check
        CHECK (main_body_part IN (${list(BODY_PARTS)})),
      ADD CONSTRAINT exercises_auxiliary_body_part_check
        CHECK (auxiliary_body_part IN (${list(BODY_PARTS)}) AND auxiliary_body_part <> main_body_part)
  `);
  await knex.raw("CREATE INDEX exercises_equipment_gin_idx ON exercises USING GIN (equipment)");
  await knex.schema.dropTable("exercise_types");
}

/** Brings the old columns back, empty: what the purge deleted can't be restored. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.createTable("exercise_types", (table) => {
    table.string("code").primary();
    table.string("name").notNullable();
    table.string("description").notNullable();
    table.boolean("is_active").notNullable().defaultTo(true);
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(`
    UPDATE session_exercises AS se SET exercise_name = e.name
      FROM exercises AS e
     WHERE e.id = se.exercise_id AND se.exercise_name IS NULL
  `);
  await knex("exercises").del();
  await knex.schema.alterTable("exercises", (table) => {
    table.dropColumns(
      "measure",
      "main_vibe",
      "second_vibe",
      "main_body_part",
      "auxiliary_body_part",
      "equipment",
    );
  });
  await knex.schema.alterTable("exercises", (table) => {
    table
      .string("type_code")
      .nullable()
      .references("code")
      .inTable("exercise_types")
      .onUpdate("CASCADE")
      .onDelete("SET NULL");
    table.string("muscle_group").nullable();
    table.string("equipment").nullable();
    table.jsonb("tags").notNullable().defaultTo(knex.raw("'[]'::jsonb"));
    table.decimal("met_value", 5, 2).nullable();
    table.decimal("seconds_per_rep", 6, 2).nullable();
  });
  await knex.raw("CREATE INDEX exercises_tags_gin_idx ON exercises USING GIN (tags)");
  await knex.raw(`
    ALTER TABLE exercises
      ADD CONSTRAINT exercises_met_value_check
        CHECK (met_value IS NULL OR (met_value >= 0.1 AND met_value <= 30)),
      ADD CONSTRAINT exercises_seconds_per_rep_check
        CHECK (seconds_per_rep IS NULL OR (seconds_per_rep >= 0.1 AND seconds_per_rep <= 120))
  `);
}
