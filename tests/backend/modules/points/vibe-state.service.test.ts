import type { VibeLedgerEntry } from "../../../../apps/backend/src/modules/points/vibe-level.repository.js";
import {
  capabilitiesFromLedger,
  sessionLevelChange,
  standingsFromLedger,
} from "../../../../apps/backend/src/modules/points/vibe-state.service.js";
import { MS_PER_DAY } from "../../../../apps/backend/src/utils/units.js";

const START = Date.UTC(2026, 8, 1, 8);
const day = (index: number) => new Date(START + index * MS_PER_DAY);
const workout = (index: number, points = 20): VibeLedgerEntry =>
  ({
    sessionId: `session-${index}`,
    domain: "strength",
    at: day(index),
    impact: 1,
    points,
    reason: "session_completed",
  }) as VibeLedgerEntry;

describe("Vibe levels read from the ledger (ADR-061)", () => {
  const ledger = [workout(0), workout(3), workout(6)];

  it("shows the capability itself, next to points that rest never lowers", () => {
    const strengthAt = (index: number) => standingsFromLedger(ledger, day(index))[0];

    expect(strengthAt(6).level).toBe(
      capabilitiesFromLedger(ledger, day(6)).get("strength")?.capability,
    );
    expect(strengthAt(90).level).toBeLessThan(strengthAt(6).level);
    expect(strengthAt(90).points).toBe(60);
  });

  it("measures a session against the level without it, whatever came later", () => {
    const change = sessionLevelChange(ledger, "strength", "session-3");

    expect(change.previousLevel).toBeGreaterThan(0);
    // One full workout on day 3 is worth ln(3 + 1).
    expect(change.newLevel - change.previousLevel).toBeCloseTo(Math.log(4), 9);
    expect(sessionLevelChange(ledger.slice(0, 2), "strength", "session-3")).toEqual(change);
  });
});
