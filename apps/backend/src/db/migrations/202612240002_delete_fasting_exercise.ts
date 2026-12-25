import type { Knex } from "knex";

const FASTING_EXERCISE = {
  id: "e0600000-0000-4000-8000-000000000049",
  name: "Intermittent Fasting Window",
  type_code: "regeneration",
  muscle_group: "core",
  equipment: "other",
  tags: JSON.stringify(["aether", "regeneration", "fasting", "protocol"]),
  is_public: true,
  description:
    "Logged fasting window as a duration protocol. A pause in the feast so the tale can digest.",
} as const;

/**
 * ADR-065: fasting has its own tracker for adults and earns no points, so the
 * catalogue exercise goes. Workouts keep their entry: the reference becomes
 * empty (ON DELETE SET NULL) and the name is stored with the entry, which this
 * fills in first where it is missing.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.raw(
    `UPDATE session_exercises AS se SET exercise_name = e.name
       FROM exercises AS e
      WHERE e.id = se.exercise_id AND se.exercise_id = ? AND se.exercise_name IS NULL`,
    [FASTING_EXERCISE.id],
  );
  await knex("exercises").where({ id: FASTING_EXERCISE.id }).del();
}

/**
 * Brings the exercise back; workouts keep the name without the reference. A
 * database that was never seeded has no exercise types and never had it.
 */
export async function down(knex: Knex): Promise<void> {
  const type: unknown = await knex("exercise_types")
    .where({ code: FASTING_EXERCISE.type_code })
    .first("code");
  if (type) {
    await knex("exercises").insert(FASTING_EXERCISE).onConflict("id").ignore();
  }
}
