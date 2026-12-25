import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
  deleteJournalHandler,
  listJournalHandler,
  saveJournalHandler,
} from "../../../../apps/backend/src/modules/journal/journal.controller.js";
import * as repo from "../../../../apps/backend/src/modules/journal/journal.repository.js";
import { athleteRequest, responseDouble } from "../../test-helpers/http-doubles.js";

jest.mock("../../../../apps/backend/src/modules/journal/journal.repository.js");
jest.mock("../../../../apps/backend/src/modules/consent/tracking-consent.service.js", () => ({
  withTrackingConsent: (_userId: string, work: (trx: unknown) => unknown) => work("trx"),
}));

const mockRepo = jest.mocked(repo);
const entry = { date: "2026-12-24", mood: 4, stress: null, sleepQuality: null };
const save = (date: string, body: unknown) =>
  saveJournalHandler(athleteRequest("user-1", { params: { date }, body }), responseDouble());

describe("journal controller (US-25.1)", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-24T12:00:00.000Z"));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("saves the day's entry; a day that has begun in Kiribati is not the future", async () => {
    mockRepo.upsertEntry.mockResolvedValue(entry);
    const res = responseDouble();
    const { date, ...values } = entry;
    await saveJournalHandler(athleteRequest("user-1", { params: { date }, body: values }), res);
    expect(mockRepo.upsertEntry).toHaveBeenCalledWith("user-1", date, values, "trx");
    expect(res.json).toHaveBeenCalledWith({ entry });
    await expect(save("2026-12-25", values)).resolves.toBeUndefined();
  });

  it.each([
    ["2026-12-26", "JOURNAL_DATE_IN_FUTURE"],
    ["2026-02-30", "JOURNAL_DATE_INVALID"],
    ["today", "JOURNAL_DATE_INVALID"],
  ])("refuses the day %s", async (date, code) => {
    await expect(save(date, { mood: 3 })).rejects.toMatchObject({ status: 400, code });
    expect(mockRepo.upsertEntry).not.toHaveBeenCalled();
  });

  it("names the future day first when the entry is invalid too", async () => {
    await expect(save("2026-12-26", { mood: 6 })).rejects.toMatchObject({
      code: "JOURNAL_DATE_IN_FUTURE",
    });
  });

  it.each([
    ["nothing", undefined],
    ["only empty values", { mood: null, stress: null, sleepQuality: null }],
    ["a value above the scale", { mood: 6 }],
    ["a value below the scale", { stress: 0 }],
    ["half a step", { sleepQuality: 2.5 }],
  ])("refuses an entry with %s", async (_case, body) => {
    await expect(save("2026-12-24", body)).rejects.toMatchObject({
      status: 400,
      code: "JOURNAL_ENTRY_INVALID",
    });
  });

  it("lists a range and refuses one without an end", async () => {
    mockRepo.listEntries.mockResolvedValue([entry]);
    const res = responseDouble();
    const query = { from: "2026-12-01", to: "2026-12-31" };
    await listJournalHandler(athleteRequest("user-1", { query }), res);
    expect(mockRepo.listEntries).toHaveBeenCalledWith("user-1", query.from, query.to);
    expect(res.json).toHaveBeenCalledWith({ entries: [entry] });
    await expect(
      listJournalHandler(athleteRequest("user-1", { query: { from: query.from } }), res),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_RANGE" });
  });

  it("deletes with 204", async () => {
    const res = responseDouble();
    await deleteJournalHandler(athleteRequest("user-1", { params: { date: entry.date } }), res);
    expect(mockRepo.deleteEntry).toHaveBeenCalledWith("user-1", entry.date);
    expect(res.status).toHaveBeenCalledWith(204);
  });
});
