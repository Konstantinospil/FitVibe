import type { Knex } from "knex";
import { loadGlobalWorkouts, toWorkoutStructure } from "../fixtures/globalWorkouts.js";

/** Nobody can edit global workouts in the app, so the file always wins (ADR-086). */
export async function seed(knex: Knex): Promise<void> {
  const rows = loadGlobalWorkouts().map((workout) => ({
    id: workout.id,
    owner_id: null,
    source_session_id: null,
    name: workout.name,
    description: workout.description,
    planned_duration_min: workout.planned_duration_min,
    structure: JSON.stringify(toWorkoutStructure(workout)),
    visibility: "public",
  }));
  await knex("workout_templates")
    .insert(rows)
    .onConflict("id")
    .merge(["name", "description", "planned_duration_min", "structure"]);
}
