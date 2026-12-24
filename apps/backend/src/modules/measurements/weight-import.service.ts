import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { dayInTimeZone } from "../../utils/days.js";
import { getAttributeByNormalizedKey, listSelections } from "./measurements.repository.js";
import {
  parseWeightFile,
  WeightFileError,
  type ParsedWeightFile,
  type WeightRow,
} from "./weight-import.parser.js";

const WEIGHT_KEY = "weight";
const UNLIMITED = { minKg: 0, maxKg: Number.MAX_SAFE_INTEGER };

export interface WeightImportInput {
  content: string;
  unit: "kg" | "lb";
  timeZone: string;
}

export interface WeightImportReport {
  /** Rows a preview would save, or an import has saved. */
  ready: number;
  /** Rows left out because their day already has a weight. */
  alreadyRecorded: number;
  errors: ParsedWeightFile["errors"];
}

/** The rows whose day has no weight yet, by the athlete's calendar. */
async function newRows(
  executor: Knex,
  userId: string,
  attributeId: string,
  rows: WeightRow[],
  timeZone: string,
): Promise<WeightRow[]> {
  const recorded = await executor.raw<{ rows: Array<{ day: string }> }>(
    `SELECT DISTINCT to_char(measured_at AT TIME ZONE ?, 'YYYY-MM-DD') AS day
       FROM bio_attribute_values
      WHERE user_id = ? AND attribute_id = ? AND deactivated_at IS NULL`,
    [timeZone, userId, attributeId],
  );
  const days = new Set(recorded.rows.map(({ day }) => day));
  return rows.filter(({ day }) => !days.has(day));
}

/**
 * Checks a weight file and, when `save` is set, records its rows (US-25.2).
 * Both paths run the same checks. Saving holds the athlete's row, so the same
 * file sent twice at once is recorded once; the rows go in together or not at all.
 */
export async function importWeights(
  userId: string,
  { content, unit, timeZone }: WeightImportInput,
  save: boolean,
): Promise<WeightImportReport> {
  const attribute = await getAttributeByNormalizedKey("bio", WEIGHT_KEY);
  if (!attribute) {
    throw new HttpError(404, "MEASUREMENT_ATTRIBUTE_NOT_FOUND", "Attribute not found");
  }
  const selection = (await listSelections("bio", userId)).find(
    (item) => item.attribute_id === attribute.id,
  );
  if (!(selection?.is_visible ?? attribute.is_default)) {
    throw new HttpError(403, "MEASUREMENT_NOT_ENABLED", "Measurement is not enabled");
  }

  let parsed: ParsedWeightFile;
  try {
    parsed = parseWeightFile(content, {
      unit,
      today: dayInTimeZone(timeZone),
      minKg: Number(attribute.min_value_metric ?? UNLIMITED.minKg),
      maxKg: Number(attribute.max_value_metric ?? UNLIMITED.maxKg),
    });
  } catch (error) {
    if (error instanceof WeightFileError) {
      throw new HttpError(400, error.code, error.code);
    }
    throw error;
  }

  const report = (fresh: WeightRow[]): WeightImportReport => ({
    ready: fresh.length,
    alreadyRecorded: parsed.rows.length - fresh.length,
    errors: parsed.errors,
  });
  if (!save) {
    return report(await newRows(db, userId, attribute.id, parsed.rows, timeZone));
  }
  return db.transaction(async (trx) => {
    await trx("users").where({ id: userId }).forUpdate().first("id");
    const fresh = await newRows(trx, userId, attribute.id, parsed.rows, timeZone);
    if (fresh.length > 0) {
      // Noon keeps the day the same in nearby time zones; today's noon may still be ahead.
      await trx.raw(
        `INSERT INTO bio_attribute_values (user_id, attribute_id, value_number, measured_at)
         SELECT ?, ?, file.kg, LEAST((file.day + time '12:00') AT TIME ZONE ?, now())
           FROM unnest(?::date[], ?::numeric[]) AS file(day, kg)`,
        [userId, attribute.id, timeZone, fresh.map(({ day }) => day), fresh.map(({ kg }) => kg)],
      );
    }
    return report(fresh);
  });
}
