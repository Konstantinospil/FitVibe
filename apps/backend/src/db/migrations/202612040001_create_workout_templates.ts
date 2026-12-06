import type { Knex } from "knex";

/**
 * ADR-052: a reusable workout is a named pointer to the planned structure of one
 * of its owner's sessions. It holds no exercises of its own.
 *
 * - At most one active (not archived) workout per source session.
 * - Deleting the owner or the source session removes the workout.
 * - `sessions.template_id` records which workout a session was planned from;
 *   it is cleared, not cascaded, when the workout goes away.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("workout_templates", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table.uuid("owner_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
    table
      .uuid("source_session_id")
      .notNullable()
      .references("id")
      .inTable("sessions")
      .onDelete("CASCADE");
    table.text("name").notNullable();
    table.text("visibility").notNullable().defaultTo("private");
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("archived_at", { useTz: true }).nullable();

    table.index(["owner_id", "archived_at"], "idx_workout_templates_owner");
    table.index(["visibility", "created_at"], "idx_workout_templates_visibility");
  });

  await knex.raw(`
    ALTER TABLE workout_templates
      ADD CONSTRAINT workout_templates_visibility_check
      CHECK (visibility IN ('private', 'public'))
  `);
  await knex.raw(`
    ALTER TABLE workout_templates
      ADD CONSTRAINT workout_templates_name_check
      CHECK (length(btrim(name)) > 0)
  `);
  await knex.raw(`
    CREATE UNIQUE INDEX uq_workout_templates_active_source
      ON workout_templates (source_session_id)
      WHERE archived_at IS NULL
  `);

  await knex.schema.alterTable("sessions", (table) => {
    table
      .uuid("template_id")
      .nullable()
      .references("id")
      .inTable("workout_templates")
      .onDelete("SET NULL");
    table.index(["template_id"], "idx_sessions_template_id");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("sessions", (table) => {
    table.dropIndex(["template_id"], "idx_sessions_template_id");
    table.dropColumn("template_id");
  });
  await knex.schema.dropTableIfExists("workout_templates");
}
