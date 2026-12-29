import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Knex } from "knex";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as repo from "../../../../apps/backend/src/modules/consent/tracking-consent.repository.js";
import { TRACKING_CONSENT_VERSION } from "../../../../apps/backend/src/modules/consent/tracking-consent.schemas.js";
import * as service from "../../../../apps/backend/src/modules/consent/tracking-consent.service.js";
import {
  deleteAllFasts,
  withAthleteLocked,
} from "../../../../apps/backend/src/modules/fasts/fasts.repository.js";
import { deleteAllEntries } from "../../../../apps/backend/src/modules/journal/journal.repository.js";
import { deleteImportedWeights } from "../../../../apps/backend/src/modules/measurements/measurements.repository.js";
import { deleteAllProgressPhotos } from "../../../../apps/backend/src/modules/users/users.body-progress.repository.js";
import { removeStorageObjects } from "../../../../apps/backend/src/services/mediaStorage.service.js";
import { getDateOfBirth } from "../../../../apps/backend/src/modules/users/users.profile.repository.js";

jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/consent/tracking-consent.repository.js");
jest.mock("../../../../apps/backend/src/modules/fasts/fasts.repository.js");
jest.mock("../../../../apps/backend/src/modules/journal/journal.repository.js");
jest.mock("../../../../apps/backend/src/modules/measurements/measurements.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.profile.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.body-progress.repository.js");
jest.mock("../../../../apps/backend/src/services/mediaStorage.service.js");

const mockRepo = jest.mocked(repo);
const trx = {} as Knex.Transaction;
const givenAt = new Date("2026-12-25T10:00:00.000Z");
const given = { given: true, givenAt: givenAt.toISOString(), eligible: true, minimumAgeYears: 13 };

describe("tracking consent service (US-25.5)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(withAthleteLocked).mockImplementation((_userId, work) => work(trx));
    jest.mocked(getDateOfBirth).mockResolvedValue("1990-01-01");
    mockRepo.findOpenConsent.mockResolvedValue(undefined);
    mockRepo.insertConsent.mockResolvedValue(givenAt);
    mockRepo.closeConsents.mockResolvedValue([]);
    jest.mocked(deleteAllProgressPhotos).mockResolvedValue(["progress/u1/a.jpg"]);
    jest.mocked(removeStorageObjects).mockResolvedValue();
  });

  it("records and audits a first consent, and keeps it when given again", async () => {
    await expect(service.giveTrackingConsent("u1", TRACKING_CONSENT_VERSION)).resolves.toEqual(
      given,
    );
    mockRepo.findOpenConsent.mockResolvedValue(givenAt);
    await expect(service.giveTrackingConsent("u1", TRACKING_CONSENT_VERSION)).resolves.toEqual(
      given,
    );
    await expect(service.getTrackingConsent("u1")).resolves.toEqual(given);
    expect(mockRepo.insertConsent).toHaveBeenCalledTimes(1);
    expect(jest.mocked(insertAudit).mock.calls.map(([entry]) => entry.action)).toEqual([
      "consent_given",
    ]);
  });

  it("refuses an outdated text and an account without a date of birth", async () => {
    await expect(service.giveTrackingConsent("u1", "2020-01-01")).rejects.toMatchObject({
      status: 409,
      code: "E.CONSENT.VERSION_OUTDATED",
    });
    jest.mocked(getDateOfBirth).mockResolvedValue(null);
    await expect(service.giveTrackingConsent("u1", TRACKING_CONSENT_VERSION)).rejects.toMatchObject(
      { status: 403, code: "E.USER.AGE_RESTRICTED" },
    );
    expect(mockRepo.insertConsent).not.toHaveBeenCalled();
  });

  it("runs a change only with consent, inside the athlete's lock", async () => {
    const work = jest.fn(() => Promise.resolve("done"));
    await expect(service.withTrackingConsent("u1", work)).rejects.toMatchObject({
      status: 403,
      code: "E.CONSENT.REQUIRED",
    });
    expect(work).not.toHaveBeenCalled();
    mockRepo.findOpenConsent.mockResolvedValue(givenAt);
    await expect(service.withTrackingConsent("u1", work)).resolves.toBe("done");
    expect(work).toHaveBeenCalledWith(trx);
    expect(mockRepo.findOpenConsent).toHaveBeenLastCalledWith("u1", TRACKING_CONSENT_VERSION, trx);
  });

  it("deletes the data with the withdrawal and audits each closed version", async () => {
    mockRepo.closeConsents.mockResolvedValue(["old", "new"]);
    await service.withdrawTrackingConsent("u1");
    for (const remove of [
      deleteAllEntries,
      deleteAllFasts,
      deleteImportedWeights,
      deleteAllProgressPhotos,
    ]) {
      expect(remove).toHaveBeenCalledWith("u1", trx);
    }
    expect(removeStorageObjects).toHaveBeenCalledWith(["progress/u1/a.jpg"]);
    expect(jest.mocked(insertAudit).mock.calls.map(([entry]) => entry.metadata)).toEqual([
      { purpose: "daily_tracking", version: "old" },
      { purpose: "daily_tracking", version: "new" },
    ]);
  });

  it("reports nothing as withdrawn when a photo file can't be deleted", async () => {
    jest.mocked(removeStorageObjects).mockRejectedValue(new Error("disk error"));
    mockRepo.closeConsents.mockResolvedValue(["new"]);
    await expect(service.withdrawTrackingConsent("u1")).rejects.toThrow("disk error");
    expect(insertAudit).not.toHaveBeenCalled();
  });
});
