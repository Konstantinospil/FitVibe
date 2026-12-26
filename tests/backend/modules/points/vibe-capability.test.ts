import { describe, expect, it } from "@jest/globals";

import {
  CAPABILITY_FLOOR_SHARE,
  CAPABILITY_HALF_LIFE_DAYS,
  CAPABILITY_MIN_RESET_IMPACT,
  CAPABILITY_REFERENCE_EXPERIENCE_DAYS,
  CAPABILITY_STARTER_PEAK,
  calculateVibeCapabilities,
  decayFactor,
  retention,
  type VibeTrainingEvent,
} from "../../../../apps/backend/src/modules/points/vibe-capability.js";
import { VIBE_DOMAIN_CODES } from "../../../../apps/backend/src/modules/points/vibe-level.constants.js";
import type { DomainCode } from "../../../../apps/backend/src/modules/points/points.types.js";

const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2026, 0, 1);
const day = (n: number) => new Date(START + n * DAY);
const WEEKS_OF_TRAINING = 12;
const TRAINING_DAYS = [0, 2, 4];
const TYPICAL_IMPACT = 0.8;

/** Three sessions a week for twelve weeks; returns the events and the last training day. */
function steadyBlock(domain: DomainCode, impact = TYPICAL_IMPACT) {
  const events: VibeTrainingEvent[] = [];
  for (let week = 0; week < WEEKS_OF_TRAINING; week += 1) {
    for (const offset of TRAINING_DAYS) {
      events.push({ domain, at: day(week * 7 + offset), impact });
    }
  }
  return { events, lastDay: (WEEKS_OF_TRAINING - 1) * 7 + TRAINING_DAYS[TRAINING_DAYS.length - 1] };
}

const formAt = (events: VibeTrainingEvent[], domain: DomainCode, dayIndex: number) =>
  calculateVibeCapabilities(events, day(dayIndex)).get(domain)?.form ?? null;

describe("ADR-041 retention", () => {
  it("keeps half after each Vibe's half-life at the reference experience", () => {
    for (const domain of VIBE_DOMAIN_CODES) {
      expect(
        retention(domain, CAPABILITY_REFERENCE_EXPERIENCE_DAYS, CAPABILITY_HALF_LIFE_DAYS[domain]),
      ).toBeCloseTo(0.5, 6);
    }
  });

  it("matches the ADR's reference k0 for a 30-day half-life", () => {
    expect(decayFactor("explosivity")).toBeCloseTo(0.0147, 4);
  });

  it("decays structural Vibes slower than metabolic ones", () => {
    expect(decayFactor("strength")).toBeLessThan(decayFactor("endurance"));
  });

  it("softens the decay with experience", () => {
    const rest = 28;
    expect(retention("strength", 365, rest)).toBeGreaterThan(retention("strength", 30, rest));
  });

  it("keeps everything without rest", () => {
    expect(retention("endurance", 100, 0)).toBe(1);
  });
});

describe("calculateVibeCapabilities", () => {
  it("returns every Vibe in canonical order with no form for an untrained Vibe", () => {
    const result = calculateVibeCapabilities([], day(0));
    expect([...result.keys()]).toEqual(VIBE_DOMAIN_CODES);
    expect(result.get("agility")).toEqual({
      domain: "agility",
      capability: 0,
      peak: 0,
      form: null,
      lastTrainedAt: null,
    });
  });

  it("does not show full form after a first session", () => {
    const form = formAt([{ domain: "agility", at: day(0), impact: 1 }], "agility", 1);
    expect(form).toBeGreaterThan(0);
    expect(form).toBeLessThan(0.1);
  });

  it("reaches full form with steady training and loses it while resting", () => {
    const { events, lastDay } = steadyBlock("strength");
    const atEnd = formAt(events, "strength", lastDay);
    const afterFourWeeks = formAt(events, "strength", lastDay + 28);
    const afterEightWeeks = formAt(events, "strength", lastDay + 56);
    expect(atEnd).toBeCloseTo(1, 2);
    expect(afterFourWeeks).toBeLessThan(atEnd ?? 0);
    expect(afterEightWeeks).toBeLessThan(afterFourWeeks ?? 0);
  });

  it("never drops below the floor share of the athlete's own peak", () => {
    const { events, lastDay } = steadyBlock("endurance");
    const longBreak = 365;
    expect(formAt(events, "endurance", lastDay + longBreak)).toBeCloseTo(CAPABILITY_FLOOR_SHARE, 6);
  });

  it("does not let token sessions hold the decay off", () => {
    const { events, lastDay } = steadyBlock("strength");
    const tokenEvery = 14;
    const tokens = 13;
    const withTokens = [...events];
    for (let index = 1; index <= tokens; index += 1) {
      withTokens.push({
        domain: "strength",
        at: day(lastDay + index * tokenEvery),
        impact: CAPABILITY_MIN_RESET_IMPACT / 2,
      });
    }
    const readDay = lastDay + tokens * tokenEvery;
    expect(formAt(withTokens, "strength", readDay)).toBeCloseTo(
      formAt(events, "strength", readDay) ?? 0,
      2,
    );
  });

  it("makes lost capability rebuild: one session after a break doesn't restore it", () => {
    const { events, lastDay } = steadyBlock("strength");
    const breakDays = 90;
    const comeback = [
      ...events,
      { domain: "strength" as const, at: day(lastDay + breakDays), impact: 1 },
    ];
    expect(formAt(comeback, "strength", lastDay + breakDays)).toBeLessThan(0.5);
  });

  it("ignores sessions after the read time and keeps Vibes separate", () => {
    const { events, lastDay } = steadyBlock("strength");
    const result = calculateVibeCapabilities(
      [...events, { domain: "strength", at: day(lastDay + 30), impact: 1 }],
      day(lastDay),
    );
    expect(result.get("strength")?.lastTrainedAt).toBe(day(lastDay).toISOString());
    expect(result.get("endurance")?.form).toBeNull();
  });

  it("measures form against the starter peak until the athlete's own is higher", () => {
    const capability = calculateVibeCapabilities(
      [{ domain: "regeneration", at: day(0), impact: 1 }],
      day(2),
    ).get("regeneration");
    expect(capability?.peak).toBeLessThan(CAPABILITY_STARTER_PEAK);
    expect(capability?.form).toBeCloseTo(
      (capability?.capability ?? 0) / CAPABILITY_STARTER_PEAK,
      9,
    );
  });
});

describe("the Vibe level athletes see (ADR-061)", () => {
  const levelOn = (events: VibeTrainingEvent[], dayIndex: number) =>
    calculateVibeCapabilities(events, day(dayIndex)).get("strength")?.capability ?? 0;

  it("starts at 0 and builds from the days after the first workout", () => {
    const first = [{ domain: "strength" as const, at: day(0), impact: 1 }];
    expect(levelOn([], 0)).toBe(0);
    expect(levelOn(first, 0)).toBe(0);
    expect(levelOn(first, 1)).toBeGreaterThan(0);
  });

  it("keeps rising with years of steady training, without a ceiling", () => {
    const years = (count: number) =>
      Array.from({ length: count * 183 }, (_, index) => ({
        domain: "strength" as const,
        at: day(index * 2),
        impact: 1,
      }));
    const [one, three, nine] = [1, 3, 9].map((count) => levelOn(years(count), count * 365));
    expect(three).toBeGreaterThan(one);
    expect(nine).toBeGreaterThan(three);
  });

  it("falls with rest, but never below the floor share of the athlete's best", () => {
    const { events, lastDay } = steadyBlock("strength");
    const best = levelOn(events, lastDay);
    expect(levelOn(events, lastDay + 60)).toBeLessThan(best);
    expect(levelOn(events, lastDay + 3650)).toBeCloseTo(best * CAPABILITY_FLOOR_SHARE, 6);
  });
});
