import { describe, expect, it } from "vitest";
import { ACCOUNT_LIMITS } from "../../../../apps/frontend/src/config/account";
import {
  dateOfBirthBounds,
  dateYearsAgo,
  isDateOfBirthInRange,
} from "../../../../apps/frontend/src/lib/account/dateOfBirth";

const TODAY = new Date("2026-12-07T12:00:00.000Z");

describe("dateOfBirth (shared by registration and Settings)", () => {
  it("counts years back from today's UTC date", () => {
    expect(dateYearsAgo(10, TODAY)).toBe("2016-12-07");
    expect(dateYearsAgo(0, new Date("2026-12-07T23:59:59.999Z"))).toBe("2026-12-07");
  });

  it("bounds a date of birth by the account ages", () => {
    expect(dateOfBirthBounds(TODAY)).toEqual({
      min: dateYearsAgo(ACCOUNT_LIMITS.maxAgeYears, TODAY),
      max: dateYearsAgo(ACCOUNT_LIMITS.minAgeYears, TODAY),
    });
  });

  it("accepts the bounds themselves and refuses dates outside them", () => {
    const { min, max } = dateOfBirthBounds(TODAY);
    expect(isDateOfBirthInRange(min, TODAY)).toBe(true);
    expect(isDateOfBirthInRange(max, TODAY)).toBe(true);
    expect(isDateOfBirthInRange(dateYearsAgo(ACCOUNT_LIMITS.minAgeYears - 1, TODAY), TODAY)).toBe(
      false,
    );
    expect(isDateOfBirthInRange(dateYearsAgo(ACCOUNT_LIMITS.maxAgeYears + 1, TODAY), TODAY)).toBe(
      false,
    );
  });

  it("refuses anything that isn't a YYYY-MM-DD date", () => {
    expect(isDateOfBirthInRange("", TODAY)).toBe(false);
    expect(isDateOfBirthInRange("07/12/2000", TODAY)).toBe(false);
  });
});
