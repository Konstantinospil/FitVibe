import { z } from "zod";

/** Kiribati: the first place on Earth where a new day begins (UTC+14). */
const EARLIEST_ZONE_OFFSET_MS = 14 * 60 * 60 * 1000;
const ISO_DATE_LENGTH = "YYYY-MM-DD".length;

const isRealDay = (value: string) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
};

/** A calendar day that exists, as `YYYY-MM-DD`. */
export const isoDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDay, "Not a calendar day");

/** The latest day that has begun anywhere on Earth: no device can honestly name a later one. */
export function latestDayOnEarth(now: Date = new Date()): string {
  return new Date(now.getTime() + EARLIEST_ZONE_OFFSET_MS).toISOString().slice(0, ISO_DATE_LENGTH);
}

/** The calendar day in a time zone, as `YYYY-MM-DD`. */
export function dayInTimeZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Longest range one calendar request may ask for: a month grid and some room. */
export const CALENDAR_RANGE_MAX_DAYS = 62;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const isOrderedRange = ({ from, to }: { from: string; to: string }) => {
  const length = Date.parse(to) - Date.parse(from);
  return length >= 0 && length <= CALENDAR_RANGE_MAX_DAYS * MS_PER_DAY;
};
const RANGE_MESSAGE = `Provide from and to, at most ${CALENDAR_RANGE_MAX_DAYS} days apart`;

/** `?from=&to=` as calendar days, both included. */
export const dayRangeSchema = z
  .object({ from: isoDaySchema, to: isoDaySchema })
  .refine(isOrderedRange, RANGE_MESSAGE);

/** `?from=&to=` as points in time. */
export const timeRangeSchema = z
  .object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
  })
  .refine(isOrderedRange, RANGE_MESSAGE);
