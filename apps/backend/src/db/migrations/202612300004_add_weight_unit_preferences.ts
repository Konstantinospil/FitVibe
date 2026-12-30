import type { Knex } from "knex";

/**
 * ADR-082: body weight and lifted weight each have a unit of their own, because one
 * metric/imperial choice can't serve an athlete who weighs in stones and lifts in
 * kilograms. Null follows `users.units`. The lists mirror BODY_WEIGHT_UNITS and
 * LOAD_UNITS (users.types.ts). Stored weights are kilograms in any case.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("users", (table) => {
    table.string("body_weight_unit", 2).nullable();
    table.string("load_unit", 2).nullable();
  });
  await knex.raw(`
    ALTER TABLE users
    ADD CONSTRAINT users_body_weight_unit_check
      CHECK (body_weight_unit IS NULL OR body_weight_unit IN ('kg', 'lb', 'st')),
    ADD CONSTRAINT users_load_unit_check
      CHECK (load_unit IS NULL OR load_unit IN ('kg', 'lb'))
  `);
}

export async function down(knex: Knex): Promise<void> {
  // The checks go with their columns.
  await knex.schema.alterTable("users", (table) => {
    table.dropColumn("body_weight_unit");
    table.dropColumn("load_unit");
  });
}
