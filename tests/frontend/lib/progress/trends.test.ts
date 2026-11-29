import { describe, expect, it } from "vitest";
import { fillTrendBuckets } from "../../../../apps/frontend/src/lib/progress/trends";

// Wednesday 25 November 2026, 15:00 UTC.
const NOW = Date.parse("2026-11-25T15:00:00.000Z");

describe("fillTrendBuckets", () => {
  it("returns every day of the period, oldest first, with zero where nothing was done", () => {
    const filled = fillTrendBuckets(
      [{ date: "2026-11-24T00:00:00.000Z", sessions: 2, volume: 900 }],
      7,
      "day",
      NOW,
    );

    // The server's cutoff is 7 days before now, so the first, partial day counts too.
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
      // 31 days back is Sunday 25 October, so the first week starts on Monday the 19th.
      31,
      "week",
      NOW,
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
});
