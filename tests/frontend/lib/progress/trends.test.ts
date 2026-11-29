import { describe, expect, it } from "vitest";
import {
  fillTrendBuckets,
  lastDaysRange,
  rangeDays,
} from "../../../../apps/frontend/src/lib/progress/trends";

// Wednesday 25 November 2026, 15:00 UTC, 7 days back.
const LAST_WEEK = { from: "2026-11-18T15:00:00.000Z", to: "2026-11-25T15:00:00.000Z" };

describe("fillTrendBuckets", () => {
  it("returns every day of the range, oldest first, with zero where nothing was done", () => {
    const filled = fillTrendBuckets(
      [{ date: "2026-11-24T00:00:00.000Z", sessions: 2, volume: 900 }],
      LAST_WEEK,
      "day",
    );

    // The first, partial day counts too.
    expect(filled.map((point) => point.date.slice(0, 10))).toEqual([
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
    ]);
    expect(filled[6]).toEqual({ date: "2026-11-24T00:00:00.000Z", sessions: 2, volume: 900 });
    expect(filled[7]).toEqual({ date: "2026-11-25T00:00:00.000Z", sessions: 0, volume: 0 });
  });

  it("groups by weeks starting on Monday, as the server does", () => {
    const filled = fillTrendBuckets(
      [{ date: "2026-11-16T00:00:00.000Z", sessions: 3, volume: 1200 }],
      // Sunday 25 October to Wednesday 25 November.
      { from: "2026-10-25T15:00:00.000Z", to: "2026-11-25T15:00:00.000Z" },
      "week",
    );

    expect(filled.map((point) => point.date.slice(0, 10))).toEqual([
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
    ]);
    expect(filled[4]).toEqual({ date: "2026-11-16T00:00:00.000Z", sessions: 3, volume: 1200 });
    expect(filled[5].sessions).toBe(0);
  });

  it("groups by calendar months, across a year end", () => {
    const filled = fillTrendBuckets(
      [{ date: "2027-01-01T00:00:00.000Z", sessions: 4, volume: 2000 }],
      { from: "2026-11-15T00:00:00.000Z", to: "2027-02-10T23:59:59.999Z" },
      "month",
    );

    expect(filled.map((point) => point.date.slice(0, 10))).toEqual([
      "2026-11-01",
      "2026-12-01",
      "2027-01-01",
      "2027-02-01",
    ]);
    expect(filled[2].sessions).toBe(4);
  });
});

describe("custom range helpers", () => {
  it("counts calendar days with both ends included", () => {
    expect(rangeDays("2026-11-01", "2026-11-30")).toBe(30);
    expect(rangeDays("2026-11-30", "2026-11-01")).toBe(-28);
    expect(rangeDays("", "2026-11-01")).toBeNaN();
  });

  it("builds the last N days ending today", () => {
    expect(lastDaysRange(30, Date.parse("2026-11-29T10:00:00.000Z"))).toEqual({
      from: "2026-10-31",
      to: "2026-11-29",
    });
  });
});
