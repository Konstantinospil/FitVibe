import { it, expect } from "@jest/globals";
import { randomUUID } from "node:crypto";
import db from "../../../apps/backend/src/db/index.js";
import {
  down,
  up,
} from "../../../apps/backend/src/db/migrations/202612300003_store_measurements_in_metric.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";

/**
 * ADR-082 conversion (202612300003). Runs inside one transaction that is always rolled
 * back, so the shared test database is unchanged afterwards.
 */
describeWithTestDatabase("Integration: metric measurements (202612300003)", () => {
  it("converts values and ranges by the unit a definition names", async () => {
    const trx = await db.transaction();
    try {
      await down(trx);
      await trx("roles")
        .insert({ code: "athlete", description: "athlete" })
        .onConflict("code")
        .ignore();
      const userId = randomUUID();
      await trx("users").insert({
        id: userId,
        display_name: "Metric",
        role_code: "athlete",
        password_hash: "not-a-login",
      });

      // Unit, system, range as entered, recorded value → unit, range, value afterwards.
      const cases = [
        ["length", "in", "imperial", [10, 60], 32, "cm", [25.4, 152.4], 81.28],
        ["length", " Feet ", "imperial", [1, 10], 6, "cm", [30.48, 304.8], 182.88],
        ["weight", "lb", "imperial", [44, 880], 160, "kg", [19.9581, 399.1613], 72.5748],
        ["weight", "st", "imperial", [3, 60], 11.5, "kg", [19.0509, 381.0176], 73.0284],
        ["weight", "oz", "imperial", [1, 32], 16, "g", [28.3495, 907.1847], 453.5924],
        // The name counts, not the system beside it.
        ["length", "in", "metric", [10, 60], 32, "cm", [25.4, 152.4], 81.28],
        ["length", "cm", "imperial", [40, 160], 82, "cm", [40, 160], 82],
        ["length", "cm", "metric", [40, 160], 82, "cm", [40, 160], 82],
        ["count", "reps", "imperial", [0, 100], 40, "reps", [0, 100], 40],
      ] as const;
      const rows = cases.map(([unitType, unit, system, [min, max], value], index) => ({
        id: randomUUID(),
        value,
        definition: {
          key: `metric_migration_${index}`,
          normalized_key: `metric migration ${index}`,
          label: `Metric migration ${index}`,
          unit_type: unitType,
          granularity: unit,
          measurement_system: system,
          // The other system's range is a decoy: only the definition's own one applied.
          ...(system === "imperial"
            ? { min_value_imperial: min, max_value_imperial: max, min_value_metric: 7 }
            : { min_value_metric: min, max_value_metric: max, min_value_imperial: 7 }),
        },
      }));
      await trx("bio_attributes").insert(rows.map(({ id, definition }) => ({ id, ...definition })));
      await trx("bio_attribute_values").insert(
        rows.map(({ id, value }) => ({
          user_id: userId,
          attribute_id: id,
          value_number: value,
        })),
      );

      await up(trx);

      const converted = (await trx("bio_attributes as a")
        .join("bio_attribute_values as v", "v.attribute_id", "a.id")
        .where("v.user_id", userId)
        .orderBy("a.key")
        .select("a.granularity", "a.min_value", "a.max_value", "v.value_number")) as Array<
        Record<string, string>
      >;
      expect(
        converted.map((row) => [
          row.granularity,
          [Number(row.min_value), Number(row.max_value)],
          Number(row.value_number),
        ]),
      ).toEqual(cases.map(([, , , , , unit, range, value]) => [unit, range, value]));
    } finally {
      await trx.rollback();
    }
  });
});
