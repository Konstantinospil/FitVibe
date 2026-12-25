import { HttpError } from "../../utils/http.js";
import { withTrackingConsent } from "../consent/tracking-consent.service.js";
import { assertAdultAccount } from "../users/users.age-policy.js";
import { remindAt, scheduleFastReminder } from "./fasts.reminder.service.js";
import * as repo from "./fasts.repository.js";

export interface Fast {
  id: string;
  startedAt: string;
  endedAt: string | null;
  /** From here on the app shows the reminder while the fast runs. */
  remindAt: string;
}

const toFast = (row: repo.FastRow): Fast => ({
  id: row.id,
  startedAt: row.started_at.toISOString(),
  endedAt: row.ended_at?.toISOString() ?? null,
  remindAt: remindAt(row.started_at).toISOString(),
});

const unprocessable = (code: string) => new HttpError(422, code, code);
const notFound = () => new HttpError(404, "FAST_NOT_FOUND", "FAST_NOT_FOUND");

function assertPossibleTimes(startedAt: Date, endedAt: Date | null, now: Date): void {
  if (startedAt > now || (endedAt && endedAt > now)) {
    throw unprocessable("FAST_IN_FUTURE");
  }
  if (endedAt && endedAt <= startedAt) {
    throw unprocessable("FAST_ENDS_BEFORE_START");
  }
}

export async function startFast(userId: string, startedAt?: string): Promise<Fast> {
  await assertAdultAccount(userId);
  const now = new Date();
  const start = startedAt ? new Date(startedAt) : now;
  assertPossibleTimes(start, null, now);
  const row = await withTrackingConsent(userId, async (trx) => {
    if (await repo.findRunningFast(userId, trx)) {
      throw new HttpError(409, "FAST_ALREADY_RUNNING", "FAST_ALREADY_RUNNING");
    }
    if (await repo.overlapsAnotherFast(userId, { startedAt: start, endedAt: null }, trx)) {
      throw unprocessable("FAST_OVERLAPS");
    }
    return repo.insertFast(userId, start, trx);
  });
  await scheduleFastReminder(row, now);
  return toFast(row);
}

/** Changes one or both times; giving a running fast an end finishes it. */
export async function correctFast(
  userId: string,
  id: string,
  times: { startedAt?: string; endedAt?: string | Date },
): Promise<Fast> {
  await assertAdultAccount(userId);
  const row = await withTrackingConsent(userId, async (trx) => {
    const current = await repo.findFast(userId, id, trx);
    if (!current) {
      throw notFound();
    }
    const next = {
      startedAt: times.startedAt ? new Date(times.startedAt) : current.started_at,
      endedAt: times.endedAt ? new Date(times.endedAt) : current.ended_at,
    };
    assertPossibleTimes(next.startedAt, next.endedAt, new Date());
    if (await repo.overlapsAnotherFast(userId, { id, ...next }, trx)) {
      throw unprocessable("FAST_OVERLAPS");
    }
    return repo.updateFastTimes(id, next, trx);
  });
  if (times.startedAt) {
    await scheduleFastReminder(row);
  }
  return toFast(row);
}

/** Ends the fast now, by the server's clock; ending it twice keeps the first end. */
export async function endFast(userId: string, id: string): Promise<Fast> {
  await assertAdultAccount(userId);
  const current = await repo.findFast(userId, id);
  if (!current) {
    throw notFound();
  }
  return current.ended_at ? toFast(current) : correctFast(userId, id, { endedAt: new Date() });
}

export async function removeFast(userId: string, id: string): Promise<void> {
  await assertAdultAccount(userId);
  if ((await repo.deleteFast(userId, id)) === 0) {
    throw notFound();
  }
}

export async function getRunningFast(userId: string): Promise<Fast | null> {
  await assertAdultAccount(userId);
  const row = await repo.findRunningFast(userId);
  return row ? toFast(row) : null;
}

export async function listFasts(userId: string, page: { limit: number; offset: number }) {
  await assertAdultAccount(userId);
  const { rows, total } = await repo.listFinishedFasts(userId, page);
  return { data: rows.map(toFast), total, ...page };
}

export async function fastsInRange(userId: string, from: string, to: string): Promise<Fast[]> {
  await assertAdultAccount(userId);
  return (await repo.listFastsInRange(userId, from, to)).map(toFast);
}
