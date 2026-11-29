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

/**
 * Every day or week of the period, oldest first, with the server's totals and
 * zero where nothing was done. The server returns only buckets with workouts;
 * filling the rest keeps the chart's spacing true to time. Buckets are UTC, as
 * the server groups them.
 */
export function fillTrendBuckets(
  points: readonly TrendPoint[],
  periodDays: number,
  groupBy: TrendGroupBy,
  now: number = Date.now(),
): TrendPoint[] {
  const byStart = new Map(points.map((point) => [new Date(point.date).getTime(), point]));
  const step = groupBy === "week" ? TRAINING_TIME_UNITS.daysPerWeek * DAY_MS : DAY_MS;
  const bucketStart = groupBy === "week" ? startOfUtcWeek : startOfUtcDay;
  const last = bucketStart(now);
  const filled: TrendPoint[] = [];
  for (let start = bucketStart(now - periodDays * DAY_MS); start <= last; start += step) {
    const point = byStart.get(start);
    filled.push({
      date: new Date(start).toISOString(),
      sessions: point?.sessions ?? 0,
      volume: point?.volume ?? 0,
    });
  }
  return filled;
}
