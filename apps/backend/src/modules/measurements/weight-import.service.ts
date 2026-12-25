import type { Knex } from "knex";
import { HttpError } from "../../utils/http.js";
import { dayInTimeZone } from "../../utils/days.js";
import { assertTrackingConsent, withTrackingConsent } from "../consent/tracking-consent.service.js";
import {
  getAttributeByNormalizedKey,
  insertDailyWeights,
  listRecordedDays,
  listSelections,
} from "./measurements.repository.js";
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
  userId: string,
  attributeId: string,
  rows: WeightRow[],
  timeZone: string,
  trx?: Knex.Transaction,
): Promise<WeightRow[]> {
  const days = new Set(await listRecordedDays(userId, attributeId, timeZone, trx));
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
  // A check reads the file too, so it needs the consent as well (ADR-068).
  await assertTrackingConsent(userId);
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
    return report(await newRows(userId, attribute.id, parsed.rows, timeZone));
  }
  return withTrackingConsent(userId, async (trx) => {
    const fresh = await newRows(userId, attribute.id, parsed.rows, timeZone, trx);
    if (fresh.length > 0) {
      await insertDailyWeights(userId, attribute.id, fresh, timeZone, trx);
    }
    return report(fresh);
  });
}
