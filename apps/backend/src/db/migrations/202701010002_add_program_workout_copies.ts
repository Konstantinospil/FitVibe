import type { Knex } from "knex";

/**
 * Programs can use every workout their owner can see (ADR-086). Somebody else's or a
 * global one is copied: a row with an owner and a structure, but no session. The copy
 * doesn't change with the original, which its owner can still change or remove.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("workout_templates", (table) => {
    table
      .uuid("copied_from_id")
      .nullable()
      .references("id")
      .inTable("workout_templates")
      .onDelete("SET NULL");
    table.index(["copied_from_id"], "idx_workout_templates_copied_from");
  });
  await knex.raw(`
    ALTER TABLE workout_templates
      DROP CONSTRAINT workout_templates_global_check,
      ADD CONSTRAINT workout_templates_source_check CHECK (
        CASE
          WHEN owner_id IS NULL THEN
            source_session_id IS NULL AND structure IS NOT NULL
              AND planned_duration_min IS NOT NULL AND visibility = 'public'
              AND copied_from_id IS NULL
          WHEN source_session_id IS NULL THEN
            structure IS NOT NULL AND planned_duration_min IS NOT NULL AND visibility = 'private'
          ELSE
            structure IS NULL AND planned_duration_min IS NULL AND description IS NULL
              AND copied_from_id IS NULL
        END
      )
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex("workout_templates").whereNotNull("owner_id").whereNull("source_session_id").del();
  await knex.raw(`
    ALTER TABLE workout_templates
      DROP CONSTRAINT workout_templates_source_check,
      ADD CONSTRAINT workout_templates_global_check CHECK (
        CASE WHEN owner_id IS NULL
          THEN source_session_id IS NULL AND structure IS NOT NULL
            AND planned_duration_min IS NOT NULL AND visibility = 'public'
          ELSE source_session_id IS NOT NULL AND structure IS NULL
            AND planned_duration_min IS NULL AND description IS NULL
        END
      )
  `);
  await knex.schema.alterTable("workout_templates", (table) => {
    table.dropColumn("copied_from_id");
  });
}
