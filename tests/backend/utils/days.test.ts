import { describe, expect, it } from "@jest/globals";
import {
  dayInTimeZone,
  dayRangeSchema,
  isoDaySchema,
  latestDayOnEarth,
  timeRangeSchema,
} from "../../../apps/backend/src/utils/days.js";

describe("days", () => {
  it("accepts only days that exist", () => {
    expect(isoDaySchema.safeParse("2028-02-29").success).toBe(true);
    for (const day of ["2026-02-29", "2026-13-01", "2026-1-1", "2026-12-24T00:00:00Z"]) {
      expect(isoDaySchema.safeParse(day).success).toBe(false);
    }
  });

  it("knows the day somewhere else", () => {
    const now = new Date("2026-12-24T10:30:00.000Z");
    expect(latestDayOnEarth(now)).toBe("2026-12-25");
    expect(latestDayOnEarth(new Date("2026-12-24T09:59:00.000Z"))).toBe("2026-12-24");
    expect(dayInTimeZone("Pacific/Kiritimati", now)).toBe("2026-12-25");
    expect(dayInTimeZone("Pacific/Pago_Pago", now)).toBe("2026-12-23");
  });

  it("limits a range to 62 days, in order", () => {
    const days = (from: string, to: string) => dayRangeSchema.safeParse({ from, to }).success;
    expect(days("2026-12-24", "2026-12-24")).toBe(true);
    expect(days("2026-01-01", "2026-03-04")).toBe(true);
    expect(days("2026-01-01", "2026-03-05")).toBe(false);
    expect(days("2026-12-24", "2026-12-23")).toBe(false);
    const from = "2026-12-24T00:00:00+01:00";
    expect(timeRangeSchema.safeParse({ from, to: "2026-12-24T23:59:59Z" }).success).toBe(true);
    expect(timeRangeSchema.safeParse({ from, to: "2026-12-24" }).success).toBe(false);
  });
});
