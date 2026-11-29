import { TRAINING_TIME_UNITS } from "../../config/trainingSurfaces";
import type { TrendGroupBy, TrendPoint } from "../../services/progressApi";

const DAY_MS = TRAINING_TIME_UNITS.minutesPerDay * TRAINING_TIME_UNITS.millisecondsPerMinute;

const startOfUtcDay = (time: number) => {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

/** Monday 00:00 UTC of the week holding `time`, like Postgres `date_trunc('week', …)`. */
const startOfUtcWeek = (time: number) => {
  const day = startOfUtcDay(time);
  const daysSinceMonday =
    (new Date(day).getUTCDay() + TRAINING_TIME_UNITS.daysPerWeek - 1) %
    TRAINING_TIME_UNITS.daysPerWeek;
  return day - daysSinceMonday * DAY_MS;
};

const startOfUtcMonth = (time: number) => {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
};

const BUCKETS: Record<
  TrendGroupBy,
  { start: (time: number) => number; next: (start: number) => number }
> = {
  day: { start: startOfUtcDay, next: (start) => start + DAY_MS },
  week: {
    start: startOfUtcWeek,
    next: (start) => start + TRAINING_TIME_UNITS.daysPerWeek * DAY_MS,
  },
  month: {
    start: startOfUtcMonth,
    next: (start) => {
      const date = new Date(start);
      return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    },
  },
};

/**
 * Every day, week or month from `from` to `to`, oldest first, with the server's
 * totals and zero where nothing was done. The server returns only buckets with
 * workouts; filling the rest keeps the chart's spacing true to time. Buckets are
 * UTC, as the server groups them.
 */
export function fillTrendBuckets(
  points: readonly TrendPoint[],
  range: { from: string; to: string },
  groupBy: TrendGroupBy,
): TrendPoint[] {
  const byStart = new Map(points.map((point) => [new Date(point.date).getTime(), point]));
  const bucket = BUCKETS[groupBy];
  const last = bucket.start(Date.parse(range.to));
  const filled: TrendPoint[] = [];
  for (
    let start = bucket.start(Date.parse(range.from));
    start <= last;
    start = bucket.next(start)
  ) {
    const point = byStart.get(start);
    filled.push({
      date: new Date(start).toISOString(),
      sessions: point?.sessions ?? 0,
      volume: point?.volume ?? 0,
    });
  }
  return filled;
}

/** Length of `YYYY-MM-DD`, the date part of an ISO timestamp. */
const ISO_DATE_LENGTH = "YYYY-MM-DD".length;

/** `YYYY-MM-DD` of a time, in UTC. */
export const isoDay = (time: number) => new Date(time).toISOString().slice(0, ISO_DATE_LENGTH);

/** The calendar days from `from` to `to` (YYYY-MM-DD), both included; NaN if either is unset. */
export const rangeDays = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;

/** A custom range of `days` calendar days ending today (UTC). */
export function lastDaysRange(days: number, now: number = Date.now()) {
  const today = startOfUtcDay(now);
  return { from: isoDay(today - (days - 1) * DAY_MS), to: isoDay(today) };
}
