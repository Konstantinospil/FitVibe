import { addDays, dayFromKey } from "../scheduling/sessionSchedule";
import type { JournalValues, Range } from "../../services/trackingApi";

/** Roots of the tracking queries; the calendar's day details use them too. */
export const JOURNAL_QUERY_KEY = ["journal"] as const;
export const FASTS_QUERY_KEY = ["fasts"] as const;
export const TRACKING_CONSENT_QUERY_KEY = ["tracking-consent"] as const;

export const JOURNAL_FIELDS = ["mood", "stress", "sleepQuality"] as const;
export type JournalField = (typeof JOURNAL_FIELDS)[number];

/** Every scale has the same five steps; their labels are texts (FR-018). */
export const JOURNAL_STEPS = [1, 2, 3, 4, 5] as const;

export const EMPTY_JOURNAL: JournalValues = { mood: null, stress: null, sleepQuality: null };

export const journalPath = (day: string) => `/journal?date=${day}`;

/** A local day as points in time; days with a clock change are 23 or 25 hours long. */
export function dayBounds(day: string): Range {
  const start = dayFromKey(day);
  return {
    from: start.toISOString(),
    to: new Date(addDays(start, 1).getTime() - 1).toISOString(),
  };
}
