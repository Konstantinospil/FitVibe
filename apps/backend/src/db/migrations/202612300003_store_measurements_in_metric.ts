import type { Knex } from "knex";

/**
 * ADR-087: measurement definitions are metric, and so is every recorded value.
 *
 * Until now an administrator could define a measurement in inches or pounds, and its
 * values were stored that way. The unit a definition names decides what its numbers mean,
 * so it also decides the conversion; the system beside it was only a second opinion.
 */
const TABLES = [
  ["bio_attributes", "bio_attribute_values"],
  ["perf_attributes", "perf_attribute_values"],
] as const;

const KG_PER_LB = 0.45359237;
const LITRES_PER_US_GALLON = 3.785411784;

/** Imperial units by kind: the names in use, the metric unit and its size in that unit. */
const IMPERIAL_UNITS = [
  { type: "length", names: ["in", "inch", "inches"], metric: "cm", factor: 2.54 },
  { type: "length", names: ["ft", "foot", "feet"], metric: "cm", factor: 30.48 },
  { type: "length", names: ["yd", "yard", "yards"], metric: "m", factor: 0.9144 },
  { type: "length", names: ["mi", "mile", "miles"], metric: "km", factor: 1.609344 },
  { type: "weight", names: ["lb", "lbs", "pound", "pounds"], metric: "kg", factor: KG_PER_LB },
  { type: "weight", names: ["st", "stone", "stones"], metric: "kg", factor: KG_PER_LB * 14 },
  {
    type: "weight",
    names: ["oz", "ounce", "ounces"],
    metric: "g",
    factor: (KG_PER_LB * 1000) / 16,
  },
  {
    type: "volume",
    names: ["gal", "gallon", "gallons"],
    metric: "l",
    factor: LITRES_PER_US_GALLON,
  },
] as const;

export async function up(knex: Knex): Promise<void> {
  for (const [definitions, values] of TABLES) {
    // The range that applied is the one in the definition's own system.
    await knex(definitions)
      .where({ measurement_system: "imperial" })
      .update({
        min_value_metric: knex.ref("min_value_imperial"),
        max_value_metric: knex.ref("max_value_imperial"),
      });

    for (const { type, names, metric, factor } of IMPERIAL_UNITS) {
      const found = await knex(definitions)
        .where({ unit_type: type })
        .whereRaw("lower(trim(granularity)) = ANY(?::text[])", [[...names]])
        .pluck<string[]>("id");
      if (found.length === 0) {
        continue;
      }
      await knex(values)
        .whereIn("attribute_id", found)
        .update({ value_number: knex.raw("ROUND(value_number * ?::numeric, 4)", [factor]) });
      await knex(definitions)
        .whereIn("id", found)
        .update({
          granularity: metric,
          min_value_metric: knex.raw("ROUND(min_value_metric * ?::numeric, 4)", [factor]),
          max_value_metric: knex.raw("ROUND(max_value_metric * ?::numeric, 4)", [factor]),
        });
    }

    // Its check goes with the column.
    await knex.schema.alterTable(definitions, (table) => {
      table.dropColumn("measurement_system");
      table.dropColumn("min_value_imperial");
      table.dropColumn("max_value_imperial");
      table.renameColumn("min_value_metric", "min_value");
      table.renameColumn("max_value_metric", "max_value");
    });
  }
}

/** Values stay metric, as their definitions say; which ones were imperial isn't kept. */
export async function down(knex: Knex): Promise<void> {
  for (const [definitions] of TABLES) {
    await knex.schema.alterTable(definitions, (table) => {
      table.renameColumn("min_value", "min_value_metric");
      table.renameColumn("max_value", "max_value_metric");
      table.string("measurement_system").notNullable().defaultTo("metric");
      table.decimal("min_value_imperial", 12, 4).nullable();
      table.decimal("max_value_imperial", 12, 4).nullable();
    });
    await knex.raw(
      `ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (measurement_system IN ('metric', 'imperial'))`,
      [definitions, `${definitions}_system_check`],
    );
    await knex.raw("ALTER TABLE ?? ALTER COLUMN measurement_system DROP DEFAULT", [definitions]);
  }
}
