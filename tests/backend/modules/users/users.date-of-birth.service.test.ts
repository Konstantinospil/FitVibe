import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";
import {
  DATE_OF_BIRTH_ALREADY_SET_CODE,
  setOwnDateOfBirth,
} from "../../../../apps/backend/src/modules/users/users.date-of-birth.service.js";
import * as repo from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import { getMe } from "../../../../apps/backend/src/modules/users/users.service.js";
import type { UserDetail } from "../../../../apps/backend/src/modules/users/users.types.js";

jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/users/users.profile.repository.js");
jest.mock("../../../../apps/backend/src/modules/users/users.service.js");

const mockRepo = jest.mocked(repo);

describe("own date of birth (US-24.1)", () => {
  beforeEach(() => {
    mockRepo.setDateOfBirthIfMissing.mockResolvedValue(true);
    mockRepo.profileExists.mockResolvedValue(true);
    jest.mocked(getMe).mockResolvedValue({ id: "user-1" } as UserDetail);
  });

  it.each([
    ["1990-01-01", true],
    [`${new Date().getUTCFullYear() - 16}-01-01`, false],
  ])("answers %s with whether adults-only features are open", async (date, adult) => {
    mockRepo.getDateOfBirth.mockResolvedValue(date);
    const { profile } = await setOwnDateOfBirth("user-1", date);
    expect(profile).toMatchObject({ dateOfBirth: date, isAdult: adult });
    // The audit log says that it was set, never the date.
    expect(JSON.stringify(jest.mocked(insertAudit).mock.calls)).not.toContain(date);
  });

  it("can be set only once, and only on an existing profile", async () => {
    mockRepo.setDateOfBirthIfMissing.mockResolvedValue(false);
    await expect(setOwnDateOfBirth("user-1", "1990-01-01")).rejects.toMatchObject({
      status: 409,
      code: DATE_OF_BIRTH_ALREADY_SET_CODE,
    });
    mockRepo.profileExists.mockResolvedValue(false);
    await expect(setOwnDateOfBirth("user-1", "1990-01-01")).rejects.toMatchObject({ status: 404 });
    expect(insertAudit).not.toHaveBeenCalled();
  });
});
