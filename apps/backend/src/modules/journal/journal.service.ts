import { HttpError } from "../../utils/http.js";
import { latestDayOnEarth } from "../../utils/days.js";
import { withTrackingConsent } from "../consent/tracking-consent.service.js";
import * as repo from "./journal.repository.js";
import type { JournalEntry, JournalValues } from "./journal.schemas.js";

/** A day can be recorded once it has begun somewhere on Earth. */
export function assertDayHasBegun(date: string): void {
  if (date > latestDayOnEarth()) {
    throw new HttpError(400, "JOURNAL_DATE_IN_FUTURE", "JOURNAL_DATE_IN_FUTURE");
  }
}

/** The athlete's own entries in a range, oldest first. */
export async function listEntries(
  userId: string,
  from: string,
  to: string,
): Promise<JournalEntry[]> {
  return repo.listEntries(userId, from, to);
}

/** Creates or replaces the day's one entry; needs the athlete's consent (ADR-068). */
export async function saveEntry(
  userId: string,
  date: string,
  values: JournalValues,
): Promise<JournalEntry> {
  assertDayHasBegun(date);
  return withTrackingConsent(userId, (trx) => repo.upsertEntry(userId, date, values, trx));
}

/** Deletes the day's entry; a day without one is no error. */
export async function removeEntry(userId: string, date: string): Promise<void> {
  assertDayHasBegun(date);
  await repo.deleteEntry(userId, date);
}
