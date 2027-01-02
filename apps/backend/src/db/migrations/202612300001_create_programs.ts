import type { Knex } from "knex";

/**
 * ADR-081, US-4.7: training programs without dates.
 *
 * program → variants → phases (weeks per phase, the taper last) and sessions. A
 * session points to a workout (`workout_templates`, ADR-052) and holds no exercises
 * of its own; `load_factor` scales the workout in that week.
 *
 * The bounds mirror PROGRAM_LIMITS in modules/programs/programs.schemas.ts.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("programs", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table.uuid("owner_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
    table.text("name").notNullable();
    table.text("description").nullable();
    table.text("type").notNullable();
    table.text("visibility").notNullable().defaultTo("private");
    table.timestamp("created_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("updated_at", { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp("archived_at", { useTz: true }).nullable();

    table.index(["owner_id", "archived_at"], "idx_programs_owner");
    table.index(["visibility", "created_at"], "idx_programs_visibility");
  });
  await knex.raw(`
    ALTER TABLE programs
      ADD CONSTRAINT programs_type_check CHECK (type IN ('duration', 'rotation', 'repeating')),
      ADD CONSTRAINT programs_visibility_check CHECK (visibility IN ('private', 'public')),
      ADD CONSTRAINT programs_name_check CHECK (length(btrim(name)) > 0)
  `);

  await knex.schema.createTable("program_variants", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table.uuid("program_id").notNullable().references("id").inTable("programs").onDelete("CASCADE");
    table.text("name").notNullable();
    table.integer("order_index").notNullable();
    table.integer("sessions_per_week").notNullable();

    table.unique(["program_id", "order_index"], { indexName: "uq_program_variants_order" });
  });
  await knex.raw(`
    ALTER TABLE program_variants
      ADD CONSTRAINT program_variants_sessions_per_week_check
      CHECK (sessions_per_week BETWEEN 1 AND 7)
  `);

  await knex.schema.createTable("program_phases", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table
      .uuid("variant_id")
      .notNullable()
      .references("id")
      .inTable("program_variants")
      .onDelete("CASCADE");
    table.text("kind").notNullable();
    table.integer("order_index").notNullable();
    table.integer("weeks").notNullable();

    table.unique(["variant_id", "order_index"], { indexName: "uq_program_phases_order" });
  });
  await knex.raw(`
    ALTER TABLE program_phases
      ADD CONSTRAINT program_phases_kind_check
        CHECK (kind IN ('build_up', 'strengthening', 'tapering')),
      ADD CONSTRAINT program_phases_weeks_check CHECK (weeks BETWEEN 1 AND 52)
  `);

  await knex.schema.createTable("program_sessions", (table) => {
    table.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    table
      .uuid("variant_id")
      .notNullable()
      .references("id")
      .inTable("program_variants")
      .onDelete("CASCADE");
    // Null for rotation programs, whose sessions belong to no week (US-4.9).
    table.integer("week_number").nullable();
    table.integer("order_index").notNullable();
    // A workout in an active program can't be archived; deleting its owner's account
    // or an archived workout's session removes it here too.
    table
      .uuid("template_id")
      .notNullable()
      .references("id")
      .inTable("workout_templates")
      .onDelete("CASCADE");
    table.decimal("load_factor", 4, 2).notNullable();

    table.unique(["variant_id", "week_number", "order_index"], {
      indexName: "uq_program_sessions_order",
    });
    table.index(["template_id"], "idx_program_sessions_template");
  });
  await knex.raw(`
    ALTER TABLE program_sessions
      ADD CONSTRAINT program_sessions_week_check CHECK (week_number BETWEEN 1 AND 52),
      ADD CONSTRAINT program_sessions_load_factor_check CHECK (load_factor BETWEEN 0.1 AND 3)
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("program_sessions");
  await knex.schema.dropTableIfExists("program_phases");
  await knex.schema.dropTableIfExists("program_variants");
  await knex.schema.dropTableIfExists("programs");
}
