import type { Knex } from "knex";

/**
 * ADR-043 §3: how long the athlete worked on a set, in seconds, without its rest
 * and without pauses (#365). Null for sets recorded any other way, such as in the
 * Log; earlier live sets have none, because their start was never stored.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("exercise_sets", (table) => {
    table.integer("work_sec").nullable();
  });
  await knex.raw(
    `ALTER TABLE exercise_sets ADD CONSTRAINT exercise_sets_work_sec_non_negative CHECK (work_sec >= 0)`,
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(
    "ALTER TABLE exercise_sets DROP CONSTRAINT IF EXISTS exercise_sets_work_sec_non_negative",
  );
  await knex.schema.alterTable("exercise_sets", (table) => {
    table.dropColumn("work_sec");
  });
}
