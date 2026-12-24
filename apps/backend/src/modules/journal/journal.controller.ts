import type { Request, Response } from "express";
import { HttpError, requireUserId } from "../../utils/http.js";
import { dayRangeSchema, isoDaySchema, latestDayOnEarth } from "../../utils/days.js";
import { saveJournalEntrySchema } from "./journal.schemas.js";
import { deleteEntry, listEntries, upsertEntry } from "./journal.repository.js";

function readDay(req: Request): string {
  const day = isoDaySchema.safeParse(req.params.date);
  if (!day.success) {
    throw new HttpError(400, "JOURNAL_DATE_INVALID", "JOURNAL_DATE_INVALID");
  }
  if (day.data > latestDayOnEarth()) {
    throw new HttpError(400, "JOURNAL_DATE_IN_FUTURE", "JOURNAL_DATE_IN_FUTURE");
  }
  return day.data;
}

/** GET /journal?from&to: the athlete's own entries, oldest first. */
export async function listJournalHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const range = dayRangeSchema.safeParse(req.query);
  if (!range.success) {
    throw new HttpError(400, "INVALID_RANGE", "INVALID_RANGE", range.error.flatten());
  }
  res.json({ entries: await listEntries(userId, range.data.from, range.data.to) });
}

/** PUT /journal/:date: the day's one entry, created or replaced. */
export async function saveJournalHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const date = readDay(req);
  const values = saveJournalEntrySchema.safeParse(req.body ?? {});
  if (!values.success) {
    throw new HttpError(
      400,
      "JOURNAL_ENTRY_INVALID",
      "JOURNAL_ENTRY_INVALID",
      values.error.flatten(),
    );
  }
  res.json({ entry: await upsertEntry(userId, date, values.data) });
}

/** DELETE /journal/:date: 204 also when there was nothing to delete. */
export async function deleteJournalHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  await deleteEntry(userId, readDay(req));
  res.status(204).send();
}
