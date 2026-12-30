import type { Knex } from "knex";

/**
 * ADR-081: every stored distance is in metres. An exercise's own target was the one
 * exception, in kilometres; its new name says the unit, like `distance_m` on sets.
 */
const METRES_PER_KM = 1000;

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("planned_exercise_attributes", (table) => {
    table.renameColumn("distance", "distance_m");
  });
  await knex.raw(`
    ALTER TABLE planned_exercise_attributes
    ALTER COLUMN distance_m TYPE numeric(12, 2) USING distance_m * ${METRES_PER_KM}
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE planned_exercise_attributes
    ALTER COLUMN distance_m TYPE numeric(8, 2) USING ROUND(distance_m / ${METRES_PER_KM}, 2)
  `);
  await knex.schema.alterTable("planned_exercise_attributes", (table) => {
    table.renameColumn("distance_m", "distance");
  });
}
