import { describe, it, expect, jest, beforeEach } from "@jest/globals";

import { getVibeBalance } from "../../../../apps/backend/src/modules/progress/progress.service.js";
import { listActiveVibeLedger } from "../../../../apps/backend/src/modules/points/vibe-level.repository.js";
import { ensureGamificationProjectionFresh } from "../../../../apps/backend/src/modules/points/gamification-projection.service.js";
import { VIBE_DOMAIN_CODES } from "../../../../apps/backend/src/modules/points/vibe-level.constants.js";
import type { VibeLedgerEntry } from "../../../../apps/backend/src/modules/points/vibe-level.repository.js";

jest.mock("../../../../apps/backend/src/modules/progress/progress.repository.js", () => ({}));
jest.mock("../../../../apps/backend/src/modules/points/vibe-level.repository.js", () => ({
  listActiveVibeLedger: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/points/gamification-projection.service.js", () => ({
  ensureGamificationProjectionFresh: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/points/streaks.service.js", () => ({
  calculateCurrentStreak: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn(),
}));

const DAY = 24 * 60 * 60 * 1000;
const to = new Date("2026-11-29T12:00:00.000Z");
const daysAgo = (n: number) => new Date(to.getTime() - n * DAY);
const range = { from: daysAgo(30), to, days: 30 };

const entry = (overrides: Partial<VibeLedgerEntry>): VibeLedgerEntry => ({
  domain: "strength",
  reason: "session_completed",
  sessionId: "s1",
  at: daysAgo(1),
  impact: 1,
  points: 10,
  newLevel: 1000,
  ...overrides,
});

describe("getVibeBalance", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns all six Vibes with no shares when nothing was trained", async () => {
    jest.mocked(listActiveVibeLedger).mockResolvedValue([]);

    const result = await getVibeBalance("user-1", range);

    expect(ensureGamificationProjectionFresh).toHaveBeenCalledWith("user-1");
    expect(listActiveVibeLedger).toHaveBeenCalledWith("user-1", to);
    expect(result.sessions).toBe(0);
    expect(result.vibes.map((vibe) => vibe.vibe)).toEqual(VIBE_DOMAIN_CODES);
    for (const vibe of result.vibes) {
      expect(vibe).toMatchObject({
        share: null,
        sessions: 0,
        level: 0,
        level_change: 0,
        form: null,
      });
    }
  });

  it("splits the range's impact across Vibes and counts each workout once", async () => {
    jest.mocked(listActiveVibeLedger).mockResolvedValue([
      // Before the range: sets the starting level, not the distribution.
      entry({ sessionId: "old", at: daysAgo(40), impact: 1, newLevel: 1100 }),
      entry({ sessionId: "a", at: daysAgo(10), impact: 0.6, newLevel: 1150 }),
      entry({ domain: "endurance", sessionId: "a", at: daysAgo(10), impact: 0.2, newLevel: 1020 }),
      entry({ domain: "endurance", sessionId: "b", at: daysAgo(3), impact: 0.2, newLevel: 1040 }),
      // An internal rating decay (ADR-034) is not training and moves nothing here.
      entry({ reason: "decay", sessionId: null, at: daysAgo(2), impact: 0, newLevel: 1140 }),
    ]);

    const result = await getVibeBalance("user-1", range);
    const strength = result.vibes.find((vibe) => vibe.vibe === "strength");
    const endurance = result.vibes.find((vibe) => vibe.vibe === "endurance");
    const agility = result.vibes.find((vibe) => vibe.vibe === "agility");

    expect(result.sessions).toBe(2);
    expect(strength).toMatchObject({ sessions: 1 });
    expect(strength?.share).toBeCloseTo(0.6, 9);
    expect(endurance).toMatchObject({ sessions: 2 });
    expect(endurance?.share).toBeCloseTo(0.4, 9);
    expect(agility).toMatchObject({ share: 0, sessions: 0, form: null, last_trained_at: null });
    expect(strength?.form).toBeGreaterThan(0);
    // Endurance was untrained before the range, so its whole level is new.
    expect(endurance?.level).toBeGreaterThan(0);
    expect(endurance?.level_change).toBeCloseTo(endurance?.level ?? 0, 9);
    expect(strength?.level_change).toBeLessThan(strength?.level ?? 0);
    expect(strength?.last_trained_at).toBe(daysAgo(10).toISOString());
  });

  it("reports the range it covers and never a composite score", async () => {
    jest.mocked(listActiveVibeLedger).mockResolvedValue([]);

    const result = await getVibeBalance("user-1", range);

    expect(result).toMatchObject({
      period: 30,
      from: range.from.toISOString(),
      to: to.toISOString(),
    });
    expect(Object.keys(result).sort()).toEqual(["from", "period", "sessions", "to", "vibes"]);
  });
});
