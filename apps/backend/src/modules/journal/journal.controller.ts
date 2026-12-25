import type { Request, Response } from "express";
import { HttpError, requireUserId } from "../../utils/http.js";
import { dayRangeSchema, isoDaySchema } from "../../utils/days.js";
import { saveJournalEntrySchema } from "./journal.schemas.js";
import * as service from "./journal.service.js";

function readDay(req: Request): string {
  const day = isoDaySchema.safeParse(req.params.date);
  if (!day.success) {
    throw new HttpError(400, "JOURNAL_DATE_INVALID", "JOURNAL_DATE_INVALID");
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
  res.json({ entries: await service.listEntries(userId, range.data.from, range.data.to) });
}

/** PUT /journal/:date: the day's one entry, created or replaced. */
export async function saveJournalHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const date = readDay(req);
  const values = saveJournalEntrySchema.safeParse(req.body ?? {});
  if (!values.success) {
    // A day in the future is reported first, whatever the entry holds.
    service.assertDayHasBegun(date);
    throw new HttpError(
      400,
      "JOURNAL_ENTRY_INVALID",
      "JOURNAL_ENTRY_INVALID",
      values.error.flatten(),
    );
  }
  res.json({ entry: await service.saveEntry(userId, date, values.data) });
}

/** DELETE /journal/:date: 204 also when there was nothing to delete. */
export async function deleteJournalHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  await service.removeEntry(userId, readDay(req));
  res.status(204).send();
}
