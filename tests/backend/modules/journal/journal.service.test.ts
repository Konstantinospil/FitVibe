import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as repo from "../../../../apps/backend/src/modules/journal/journal.repository.js";
import {
  assertDayHasBegun,
  listEntries,
  removeEntry,
  saveEntry,
} from "../../../../apps/backend/src/modules/journal/journal.service.js";

jest.mock("../../../../apps/backend/src/modules/journal/journal.repository.js");
jest.mock("../../../../apps/backend/src/modules/consent/tracking-consent.service.js", () => ({
  withTrackingConsent: (_userId: string, work: (trx: unknown) => unknown) => work("trx"),
}));

const mockRepo = jest.mocked(repo);
const values = { mood: 4, stress: null, sleepQuality: 2 };
const entry = { date: "2026-12-24", ...values };
const inFuture = { status: 400, code: "JOURNAL_DATE_IN_FUTURE" };

describe("journal service (US-25.1)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date("2026-12-24T12:00:00.000Z"));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("accepts a day that has begun somewhere on Earth, and no later one", () => {
    expect(() => assertDayHasBegun("2026-12-25")).not.toThrow();
    expect(() => assertDayHasBegun("2026-12-26")).toThrow(expect.objectContaining(inFuture));
  });

  it("lists the athlete's entries in the range", async () => {
    mockRepo.listEntries.mockResolvedValue([entry]);
    await expect(listEntries("user-1", "2026-12-01", "2026-12-31")).resolves.toEqual([entry]);
    expect(mockRepo.listEntries).toHaveBeenCalledWith("user-1", "2026-12-01", "2026-12-31");
  });

  it("saves the day's entry, but not for a day in the future", async () => {
    mockRepo.upsertEntry.mockResolvedValue(entry);
    await expect(saveEntry("user-1", entry.date, values)).resolves.toEqual(entry);
    await expect(saveEntry("user-1", "2026-12-26", values)).rejects.toMatchObject(inFuture);
    expect(mockRepo.upsertEntry.mock.calls).toEqual([["user-1", entry.date, values, "trx"]]);
  });

  it("deletes the day's entry, also when there is none, but not in the future", async () => {
    mockRepo.deleteEntry.mockResolvedValue(0);
    await expect(removeEntry("user-1", entry.date)).resolves.toBeUndefined();
    await expect(removeEntry("user-1", "2026-12-26")).rejects.toMatchObject(inFuture);
    expect(mockRepo.deleteEntry.mock.calls).toEqual([["user-1", entry.date]]);
  });
});
