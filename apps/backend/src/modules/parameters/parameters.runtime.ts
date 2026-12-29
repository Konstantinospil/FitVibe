import { logger } from "../../config/logger.js";
import {
  defaultParameterValues,
  isParameterKey,
  type ParameterKey,
  type ParameterValue,
  type ParameterValues,
} from "./parameters.registry.js";
import { listParameterVersions, type ParameterVersionRow } from "./parameters.repository.js";

/**
 * The parameters as this server knows them (ADR-080). Requests read them from memory. A
 * change applies at once on the server that saved it, and on the others after their next
 * refresh. Scheduled values are already here, so they start on time everywhere.
 */
const REFRESH_INTERVAL_MS = 30_000;

let versions: ParameterVersionRow[] = [];
let refreshTimer: NodeJS.Timeout | undefined;

/** The values that apply at a moment, from versions in the order of their start. */
export function parameterValuesAt(rows: readonly ParameterVersionRow[], at: Date): ParameterValues {
  const values: Record<string, string | number> = defaultParameterValues();
  for (const row of rows) {
    if (row.canceled_at === null && row.effective_at <= at && isParameterKey(row.parameter_key)) {
      values[row.parameter_key] = row.value;
    }
  }
  return values as ParameterValues;
}

export function getParameters(at: Date = new Date()): ParameterValues {
  return parameterValuesAt(versions, at);
}

export function getParameter<K extends ParameterKey>(
  key: K,
  at: Date = new Date(),
): ParameterValue<K> {
  return getParameters(at)[key];
}

export async function loadParameters(): Promise<void> {
  versions = await listParameterVersions();
}

/** Loads the parameters before the server accepts requests, then keeps them current. */
export async function startParameterRefresh(): Promise<void> {
  await loadParameters();
  refreshTimer ??= setInterval(() => {
    loadParameters().catch((err: unknown) => {
      logger.error({ err }, "[parameters] Refresh failed; the last known values stay in use");
    });
  }, REFRESH_INTERVAL_MS);
  refreshTimer.unref();
}
