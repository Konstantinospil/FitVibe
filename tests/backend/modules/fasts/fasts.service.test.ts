import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Knex } from "knex";
import * as repo from "../../../../apps/backend/src/modules/fasts/fasts.repository.js";
import { scheduleFastReminder } from "../../../../apps/backend/src/modules/fasts/fasts.reminder.service.js";
import * as service from "../../../../apps/backend/src/modules/fasts/fasts.service.js";
import { withTrackingConsent } from "../../../../apps/backend/src/modules/consent/tracking-consent.service.js";
import {
  ageRestrictedError,
  assertAdultAccount,
} from "../../../../apps/backend/src/modules/users/users.age-policy.js";

jest.mock("../../../../apps/backend/src/modules/fasts/fasts.repository.js");
jest.mock("../../../../apps/backend/src/modules/fasts/fasts.reminder.service.js", () => ({
  ...jest.requireActual<object>(
    "../../../../apps/backend/src/modules/fasts/fasts.reminder.service.js",
  ),
  scheduleFastReminder: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/users/users.age-policy.js", () => ({
  ...jest.requireActual<object>("../../../../apps/backend/src/modules/users/users.age-policy.js"),
  assertAdultAccount: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/consent/tracking-consent.service.js");

const mockRepo = jest.mocked(repo);
const NOW = new Date("2026-12-24T12:00:00.000Z");
const at = (time: string) => `2026-12-24T${time}:00.000Z`;

const row = (overrides: Partial<repo.FastRow> = {}): repo.FastRow => ({
  id: "fast-1",
  user_id: "user-1",
  started_at: new Date(at("08:00")),
  ended_at: null,
  reminder_sent_at: null,
  ...overrides,
});

describe("fasts service (US-25.3)", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    jest
      .mocked(withTrackingConsent)
      .mockImplementation((_userId, work) => work({} as Knex.Transaction));
    mockRepo.findRunningFast.mockResolvedValue(undefined);
    mockRepo.overlapsAnotherFast.mockResolvedValue(false);
    mockRepo.insertFast.mockImplementation((_userId, startedAt) =>
      Promise.resolve(row({ started_at: startedAt })),
    );
    mockRepo.updateFastTimes.mockImplementation((id, { startedAt, endedAt }) =>
      Promise.resolve(row({ id, started_at: startedAt, ended_at: endedAt })),
    );
    jest.mocked(assertAdultAccount).mockResolvedValue(undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("starts now or earlier, and reminds 24 hours after the start", async () => {
    expect(await service.startFast("user-1")).toMatchObject({ startedAt: NOW.toISOString() });
    expect(await service.startFast("user-1", at("06:30"))).toEqual({
      id: "fast-1",
      startedAt: at("06:30"),
      endedAt: null,
      remindAt: "2026-12-25T06:30:00.000Z",
    });
    expect(scheduleFastReminder).toHaveBeenCalledTimes(2);
  });

  it("refuses a second running fast, an overlap and a start in the future", async () => {
    await expect(service.startFast("user-1", at("12:01"))).rejects.toMatchObject({
      status: 422,
      code: "FAST_IN_FUTURE",
    });
    mockRepo.overlapsAnotherFast.mockResolvedValueOnce(true);
    await expect(service.startFast("user-1")).rejects.toMatchObject({ code: "FAST_OVERLAPS" });
    mockRepo.findRunningFast.mockResolvedValueOnce(row());
    await expect(service.startFast("user-1")).rejects.toMatchObject({
      status: 409,
      code: "FAST_ALREADY_RUNNING",
    });
    expect(mockRepo.insertFast).not.toHaveBeenCalled();
    expect(scheduleFastReminder).not.toHaveBeenCalled();
  });

  it("corrects one time and keeps the other; only a new start moves the reminder", async () => {
    mockRepo.findFast.mockResolvedValue(row({ ended_at: new Date(at("11:00")) }));
    expect(await service.correctFast("user-1", "fast-1", { endedAt: at("10:00") })).toMatchObject({
      startedAt: at("08:00"),
      endedAt: at("10:00"),
    });
    expect(scheduleFastReminder).not.toHaveBeenCalled();
    expect(await service.correctFast("user-1", "fast-1", { startedAt: at("07:00") })).toMatchObject(
      { startedAt: at("07:00"), endedAt: at("11:00") },
    );
    expect(scheduleFastReminder).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["before its start", { endedAt: at("07:59") }, "FAST_ENDS_BEFORE_START"],
    ["at its start", { endedAt: at("08:00") }, "FAST_ENDS_BEFORE_START"],
    ["in the future", { endedAt: at("12:01") }, "FAST_IN_FUTURE"],
  ])("refuses an end %s", async (_case, times, code) => {
    mockRepo.findFast.mockResolvedValue(row());
    await expect(service.correctFast("user-1", "fast-1", times)).rejects.toMatchObject({ code });
    expect(mockRepo.updateFastTimes).not.toHaveBeenCalled();
  });

  it("ends a fast once: a second end keeps the first", async () => {
    mockRepo.findFast.mockResolvedValue(row());
    expect((await service.endFast("user-1", "fast-1")).endedAt).toBe(NOW.toISOString());
    mockRepo.findFast.mockResolvedValue(row({ ended_at: new Date(at("11:00")) }));
    expect((await service.endFast("user-1", "fast-1")).endedAt).toBe(at("11:00"));
    expect(mockRepo.updateFastTimes).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for a fast that isn't the athlete's", async () => {
    mockRepo.findFast.mockResolvedValue(undefined);
    mockRepo.deleteFast.mockResolvedValue(0);
    const missing = { status: 404, code: "FAST_NOT_FOUND" };
    await expect(service.endFast("user-1", "other")).rejects.toMatchObject(missing);
    await expect(
      service.correctFast("user-1", "other", { endedAt: at("10:00") }),
    ).rejects.toMatchObject(missing);
    await expect(service.removeFast("user-1", "other")).rejects.toMatchObject(missing);
  });

  it("reads the running fast, a page of finished ones and those of a range", async () => {
    expect(await service.getRunningFast("user-1")).toBeNull();
    const finished = row({ ended_at: new Date(at("11:00")) });
    mockRepo.listFinishedFasts.mockResolvedValue({ rows: [finished], total: 3 });
    mockRepo.listFastsInRange.mockResolvedValue([finished]);
    const page = await service.listFasts("user-1", { limit: 1, offset: 2 });
    expect(page).toMatchObject({ total: 3, limit: 1, offset: 2 });
    expect(await service.fastsInRange("user-1", at("00:00"), at("23:00"))).toEqual(page.data);
  });

  it("does nothing for a restricted account, whatever the call", async () => {
    jest.mocked(assertAdultAccount).mockRejectedValue(ageRestrictedError());
    const calls = [
      () => service.startFast("minor"),
      () => service.correctFast("minor", "fast-1", {}),
      () => service.endFast("minor", "fast-1"),
      () => service.removeFast("minor", "fast-1"),
      () => service.getRunningFast("minor"),
      () => service.listFasts("minor", { limit: 1, offset: 0 }),
      () => service.fastsInRange("minor", at("00:00"), at("23:00")),
    ];
    for (const call of calls) {
      await expect(call()).rejects.toMatchObject({ status: 403, code: "E.USER.AGE_RESTRICTED" });
    }
    for (const query of [mockRepo.findFast, mockRepo.findRunningFast, mockRepo.deleteFast]) {
      expect(query).not.toHaveBeenCalled();
    }
  });
});
