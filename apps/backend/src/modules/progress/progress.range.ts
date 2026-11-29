import { z } from "zod";
import { MS_PER_DAY } from "../../utils/units.js";

/** Preset periods, in days, that the progress endpoints accept as `period`. */
export const PROGRESS_PERIOD_DAYS = ["7", "30", "90"] as const;
export const PROGRESS_DEFAULT_PERIOD_DAYS = 30;
/** Longest custom range (`from`–`to`), in days: one year, leap day included. */
export const PROGRESS_MAX_RANGE_DAYS = 366;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The completed workouts a progress query covers: `from` ≤ completed_at ≤ `to`. */
export interface ProgressRange {
  from: Date;
  to: Date;
  /** Length in days: the preset period, or the custom range's calendar days. */
  days: number;
}

/** A range, and whether workouts the athlete marked private count. */
export interface ProgressScope {
  range: ProgressRange;
  includePrivate: boolean;
}

const utcDay = (value: string) => Date.parse(`${value}T00:00:00.000Z`);

const isoDate = z
  .string()
  .regex(ISO_DATE, "Use a date as YYYY-MM-DD")
  // Date.parse rolls 2026-02-30 over to 2 March, so the date must read back unchanged.
  .refine((value) => {
    const time = utcDay(value);
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
  }, "Not a calendar date");

/**
 * Query fields for a progress range: a preset `period`, or `from` and `to`
 * (calendar dates, UTC, both included). Not both, and at most
 * PROGRESS_MAX_RANGE_DAYS long.
 */
export const rangeQueryShape = {
  period: z
    .enum(PROGRESS_PERIOD_DAYS)
    .transform((value) => Number.parseInt(value, 10))
    .optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
};

type RangeQuery = { period?: number; from?: string; to?: string };

/** Adds the cross-field rules of a range query to a zod object's `superRefine`. */
export function checkRangeQuery(query: RangeQuery, ctx: z.RefinementCtx): void {
  const custom = query.from !== undefined || query.to !== undefined;
  if (!custom) {
    return;
  }
  if (query.period !== undefined) {
    ctx.addIssue({ code: "custom", message: "Use either period or from and to", path: ["period"] });
    return;
  }
  if (query.from === undefined || query.to === undefined) {
    ctx.addIssue({ code: "custom", message: "Give both from and to", path: ["from"] });
    return;
  }
  const days = (utcDay(query.to) - utcDay(query.from)) / MS_PER_DAY + 1;
  if (days < 1) {
    ctx.addIssue({ code: "custom", message: "from must not be after to", path: ["from"] });
  } else if (days > PROGRESS_MAX_RANGE_DAYS) {
    ctx.addIssue({
      code: "custom",
      message: `A range can span at most ${PROGRESS_MAX_RANGE_DAYS} days`,
      path: ["to"],
    });
  }
}

/** The range a valid query asks for; without one, the default period up to now. */
export function resolveRange(
  query: RangeQuery,
  defaultPeriodDays: number = PROGRESS_DEFAULT_PERIOD_DAYS,
  now: Date = new Date(),
): ProgressRange {
  if (query.from !== undefined && query.to !== undefined) {
    const from = utcDay(query.from);
    const toExclusive = utcDay(query.to) + MS_PER_DAY;
    return {
      from: new Date(from),
      to: new Date(toExclusive - 1),
      days: Math.round((toExclusive - from) / MS_PER_DAY),
    };
  }
  const days = query.period ?? defaultPeriodDays;
  return { from: new Date(now.getTime() - days * MS_PER_DAY), to: now, days };
}

/** The range as it is reported back and audited. */
export function describeRange(range: ProgressRange) {
  return { period: range.days, from: range.from.toISOString(), to: range.to.toISOString() };
}
