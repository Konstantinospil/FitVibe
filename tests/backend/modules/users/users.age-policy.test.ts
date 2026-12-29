import { AUTH_SECURITY_POLICY } from "../../../../apps/backend/src/config/security-policy.js";
import * as profileRepository from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import {
  AGE_RESTRICTED_CODE,
  AGE_RESTRICTED_STATUS,
  assertAdultAccount,
  assertTrackingConsentAge,
  assertVisibilityAllowed,
  isAdult,
  isAdultAccount,
  isTrackingConsentAgeAccount,
  latestAdultBirthDate,
  visibilityForAccount,
} from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";

jest.mock("../../../../apps/backend/src/modules/users/users.profile.repository.js", () => ({
  getDateOfBirth: jest.fn(),
}));

const mockGetDateOfBirth = jest.mocked(profileRepository.getDateOfBirth);
const { adultAgeYears, trackingConsentAgeYears } = AUTH_SECURITY_POLICY.account;

/** A UTC instant on the given calendar day. */
function utcDay(isoDate: string, time = "12:00:00.000"): Date {
  return new Date(`${isoDate}T${time}Z`);
}

/** The ISO date `years` years after `isoDate` (same month and day). */
function plusYears(isoDate: string, years: number): string {
  const [year, rest] = [Number(isoDate.slice(0, 4)), isoDate.slice(4)];
  return `${String(year + years).padStart(4, "0")}${rest}`;
}

describe("users.age-policy (FR-017, US-24.2-AC01)", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it("reads the adult age from the shared security policy", () => {
    expect(adultAgeYears).toBe(18);
  });

  describe("age for consent to daily tracking (ADR-068, US-25.5-AC04)", () => {
    const allowedOn = async (dateOfBirth: string | null, today: string) => {
      mockGetDateOfBirth.mockResolvedValue(dateOfBirth);
      return isTrackingConsentAgeAccount("user-1", undefined, utcDay(today));
    };

    it("is 13, as the owner decided", () => {
      expect(trackingConsentAgeYears).toBe(13);
    });

    it("opens on the 13th birthday", async () => {
      expect(await allowedOn("2013-06-15", "2026-06-14")).toBe(false);
      expect(await allowedOn("2013-06-15", "2026-06-15")).toBe(true);
    });

    it("stays closed without a date of birth", async () => {
      expect(await allowedOn(null, "2026-06-15")).toBe(false);
      await expect(assertTrackingConsentAge("user-1")).rejects.toMatchObject({
        status: AGE_RESTRICTED_STATUS,
        code: AGE_RESTRICTED_CODE,
      });
    });
  });

  describe("isAdult", () => {
    const birth = "2008-06-15";
    const birthday = plusYears(birth, adultAgeYears);

    it("is restricted the day before the 18th birthday", () => {
      expect(isAdult(birth, utcDay("2026-06-14"))).toBe(false);
    });

    it("is an adult on the 18th birthday", () => {
      expect(isAdult(birth, utcDay(birthday))).toBe(true);
    });

    it("is an adult after the 18th birthday", () => {
      expect(isAdult(birth, utcDay("2026-06-16"))).toBe(true);
    });

    it("decides by the UTC calendar day, not the server's local day", () => {
      expect(isAdult(birth, utcDay("2026-06-14", "23:59:59.999"))).toBe(false);
      expect(isAdult(birth, utcDay(birthday, "00:00:00.000"))).toBe(true);
    });

    it("makes someone born on 29 February an adult on 1 March in a common year", () => {
      expect(isAdult("2008-02-29", utcDay("2026-02-28"))).toBe(false);
      expect(isAdult("2008-02-29", utcDay("2026-03-01"))).toBe(true);
    });

    it("makes someone born on 29 February an adult on 29 February in a leap year", () => {
      expect(isAdult("2010-02-28", utcDay("2028-02-28"))).toBe(true);
      expect(isAdult("2012-02-29", utcDay("2030-02-28"))).toBe(false);
      expect(isAdult("2012-02-29", utcDay("2030-03-01"))).toBe(true);
    });

    it("treats an account without a date of birth as restricted", () => {
      expect(isAdult(null, utcDay("2026-06-15"))).toBe(false);
      expect(isAdult(undefined, utcDay("2026-06-15"))).toBe(false);
    });

    it("treats a malformed date as restricted", () => {
      expect(isAdult("", utcDay("2026-06-15"))).toBe(false);
      expect(isAdult("15/06/2000", utcDay("2026-06-15"))).toBe(false);
    });
  });

  describe("latestAdultBirthDate", () => {
    it("is today minus the adult age in years", () => {
      expect(latestAdultBirthDate(utcDay("2026-12-06"))).toBe(plusYears("2026-12-06", -18));
    });

    it("clamps 29 February to 28 February in a common year, like PostgreSQL", () => {
      expect(latestAdultBirthDate(utcDay("2028-02-29"))).toBe("2010-02-28");
    });
  });

  describe("account checks", () => {
    const now = utcDay("2026-12-06");

    it("reads the date of birth once and decides adult status", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce("2000-01-01");
      await expect(isAdultAccount("user-1", now)).resolves.toBe(true);
      expect(mockGetDateOfBirth).toHaveBeenCalledTimes(1);
      expect(mockGetDateOfBirth).toHaveBeenCalledWith("user-1", undefined);
    });

    it("refuses a minor with 403 E.USER.AGE_RESTRICTED", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce("2012-01-01");
      const error = await assertAdultAccount("user-1", now).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(HttpError);
      expect(error).toMatchObject({
        status: AGE_RESTRICTED_STATUS,
        code: AGE_RESTRICTED_CODE,
      });
      expect(AGE_RESTRICTED_STATUS).toBe(403);
      expect(AGE_RESTRICTED_CODE).toBe("E.USER.AGE_RESTRICTED");
    });

    it("refuses an account without a date of birth", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce(null);
      await expect(assertAdultAccount("user-1", now)).rejects.toMatchObject({
        code: AGE_RESTRICTED_CODE,
      });
    });

    it("lets an adult through", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce("1990-05-05");
      await expect(assertAdultAccount("user-1", now)).resolves.toBeUndefined();
    });
  });

  describe("assertVisibilityAllowed", () => {
    it("allows private and an omitted visibility without reading the date of birth", async () => {
      await expect(assertVisibilityAllowed("user-1", "private")).resolves.toBeUndefined();
      await expect(assertVisibilityAllowed("user-1", undefined)).resolves.toBeUndefined();
      await expect(assertVisibilityAllowed("user-1", null)).resolves.toBeUndefined();
      expect(mockGetDateOfBirth).not.toHaveBeenCalled();
    });

    it.each(["public", "followers", "link"])(
      "refuses %s for a restricted account",
      async (visibility) => {
        mockGetDateOfBirth.mockResolvedValueOnce(null);
        await expect(assertVisibilityAllowed("user-1", visibility)).rejects.toMatchObject({
          code: AGE_RESTRICTED_CODE,
        });
      },
    );

    it("allows public for an adult", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce("1990-05-05");
      await expect(assertVisibilityAllowed("user-1", "public")).resolves.toBeUndefined();
    });
  });

  describe("visibilityForAccount", () => {
    it("keeps an inherited visibility for an adult", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce("1990-05-05");
      await expect(visibilityForAccount("user-1", "public")).resolves.toBe("public");
    });

    it("falls back to private for a restricted account", async () => {
      mockGetDateOfBirth.mockResolvedValueOnce("2015-05-05");
      await expect(visibilityForAccount("user-1", "followers")).resolves.toBe("private");
    });

    it("keeps private without reading the date of birth", async () => {
      await expect(visibilityForAccount("user-1", "private")).resolves.toBe("private");
      expect(mockGetDateOfBirth).not.toHaveBeenCalled();
    });
  });
});
