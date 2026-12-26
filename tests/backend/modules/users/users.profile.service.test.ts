import { updateProfile } from "../../../../apps/backend/src/modules/users/users.profile.service.js";
import * as repository from "../../../../apps/backend/src/modules/users/users.repository.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: { transaction: (work: (trx: string) => unknown) => work("trx") },
}));
jest.mock("../../../../apps/backend/src/modules/users/users.repository.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/users/users.mapping.js", () => ({
  toUserDetail: (user: unknown) => user,
}));

const mocked = jest.mocked(repository);
const user = { id: "u1", username: "athlete", display_name: "Athlete" };

/** The fields written to the state history: name, old and new value. */
const history = () =>
  mocked.insertStateHistory.mock.calls.map(([, field, old, next]) => [field, old, next]);

describe("updateProfile (US-1.1, US-1.3)", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mocked.findUserById.mockResolvedValue(user as never);
    mocked.fetchUserWithContacts.mockResolvedValue({ user, contacts: [], avatar: null } as never);
    mocked.getProfileByUserId.mockResolvedValue({ alias: "athlete", bio: "Old" } as never);
    mocked.getLatestUserMetrics.mockResolvedValue({
      weight: 75,
      unit: "kg",
      fitness_level_code: "beginner",
      training_frequency: "rarely",
    });
    mocked.canChangeAlias.mockResolvedValue({ allowed: true });
    mocked.checkAliasAvailable.mockResolvedValue(true);
  });

  it("stores each changed field with its history and one audit entry", async () => {
    await updateProfile("u1", {
      displayName: "New",
      bio: "Runner",
      alias: " runner ",
      weight: 176.37,
      weightUnit: "lb",
      fitnessLevel: "advanced",
      trainingFrequency: "3_4_per_week",
    });
    expect(history()).toEqual([
      ["display_name", "Athlete", "New"],
      ["bio", "Old", "Runner"],
      ["alias", "athlete", "runner"],
      ["weight", 75, 80],
      ["fitness_level", "beginner", "advanced"],
      ["training_frequency", "rarely", "3_4_per_week"],
    ]);
    // Pounds are converted; the stored unit is always kilograms.
    expect(mocked.insertUserMetric).toHaveBeenCalledWith(
      "u1",
      {
        weight: 80,
        unit: "kg",
        fitness_level_code: "advanced",
        training_frequency: "3_4_per_week",
      },
      "trx",
    );
    expect(mocked.updateProfileAlias).toHaveBeenCalledWith("u1", "runner", "trx");
    expect(mocked.updateProfileBio).toHaveBeenCalledWith("u1", "Runner", "trx");
    expect(insertAudit).toHaveBeenCalledTimes(1);
  });

  it("writes nothing for values that are already stored", async () => {
    await updateProfile("u1", {
      username: "Athlete",
      displayName: "Athlete",
      bio: "Old",
      alias: "athlete",
      weight: 75,
      fitnessLevel: "beginner",
      trainingFrequency: "rarely",
    });
    expect(history()).toEqual([]);
    expect(mocked.insertUserMetric).not.toHaveBeenCalled();
    expect(insertAudit).not.toHaveBeenCalled();
  });

  it("changes the handle through the older username field", async () => {
    await updateProfile("u1", { username: "runner" });
    expect(mocked.updateProfileAlias).toHaveBeenCalledWith("u1", "runner", "trx");
  });

  it("refuses an alias changed too recently or taken", async () => {
    mocked.canChangeAlias.mockResolvedValue({ allowed: false, daysRemaining: 1 });
    await expect(updateProfile("u1", { alias: "runner" })).rejects.toMatchObject({
      status: 429,
      code: "E.ALIAS_CHANGE_RATE_LIMITED",
      message: "Alias can only be changed once per 30 days. Please try again in 1 day.",
    });
    mocked.canChangeAlias.mockResolvedValue({ allowed: false });
    await expect(updateProfile("u1", { alias: "runner" })).rejects.toMatchObject({
      message: "Alias can only be changed once per 30 days. Please try again in 30 days.",
    });
    mocked.canChangeAlias.mockResolvedValue({ allowed: true });
    mocked.checkAliasAvailable.mockResolvedValue(false);
    await expect(updateProfile("u1", { alias: "runner" })).rejects.toMatchObject({
      status: 409,
      code: "E.PROFILE_UPDATE_FAILED",
    });
    expect(mocked.updateProfileAlias).not.toHaveBeenCalled();
  });

  it("fails for an account that is gone, before or after the change", async () => {
    mocked.findUserById.mockResolvedValue(undefined as never);
    await expect(updateProfile("u1", {})).rejects.toMatchObject({ status: 404 });
    mocked.findUserById.mockResolvedValue(user as never);
    mocked.fetchUserWithContacts.mockResolvedValue(null as never);
    await expect(updateProfile("u1", {})).rejects.toMatchObject({ status: 500 });
  });
});
