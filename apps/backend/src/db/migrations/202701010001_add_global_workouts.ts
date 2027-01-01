import type { Knex } from "knex";

/**
 * Global workouts (ADR-086): like a global exercise, a workout without an owner belongs
 * to everyone. It has no session to point to, so it holds its planned structure, length
 * and description itself. Athletes' own workouts stay pointers to a session (ADR-052).
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("workout_templates", (table) => {
    table.setNullable("owner_id");
    table.setNullable("source_session_id");
    table.text("description").nullable();
    table.integer("planned_duration_min").nullable();
    table.jsonb("structure").nullable();
  });
  await knex.raw(`
    ALTER TABLE workout_templates
      ADD CONSTRAINT workout_templates_global_check CHECK (
        CASE WHEN owner_id IS NULL
          THEN source_session_id IS NULL AND structure IS NOT NULL
            AND planned_duration_min IS NOT NULL AND visibility = 'public'
          ELSE source_session_id IS NOT NULL AND structure IS NULL
            AND planned_duration_min IS NULL AND description IS NULL
        END
      )
  `);
  await knex.raw(`
    CREATE UNIQUE INDEX uq_workout_templates_global_name
      ON workout_templates (lower(btrim(name)))
      WHERE owner_id IS NULL AND archived_at IS NULL
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex("workout_templates").whereNull("owner_id").del();
  await knex.raw("DROP INDEX uq_workout_templates_global_name");
  await knex.raw("ALTER TABLE workout_templates DROP CONSTRAINT workout_templates_global_check");
  await knex.schema.alterTable("workout_templates", (table) => {
    table.dropColumn("structure");
    table.dropColumn("planned_duration_min");
    table.dropColumn("description");
    table.dropNullable("source_session_id");
    table.dropNullable("owner_id");
  });
}
