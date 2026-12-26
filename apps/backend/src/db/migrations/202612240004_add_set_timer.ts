import type { Knex } from "knex";

/**
 * ADR-043 §3: the timer of the set to do now (#365). `sessions.set_started_at` is
 * when that set started, or will start once the rest after the last one is over.
 * Workouts already in progress start it with their last recorded set.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("sessions", (table) => {
    table.timestamp("set_started_at", { useTz: true }).nullable();
  });
  await knex.raw(`
    UPDATE sessions s
    SET set_started_at = GREATEST(
      s.started_at,
      (
        SELECT MAX(es.recorded_at)
        FROM exercise_sets es
        JOIN session_exercises se ON se.id = es.session_exercise_id
        WHERE se.session_id = s.id
      )
    )
    WHERE s.status = 'in_progress'
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("sessions", (table) => {
    table.dropColumn("set_started_at");
  });
}
