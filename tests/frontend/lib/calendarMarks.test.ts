import type { TFunction } from "i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadDayMarks } from "../../src/lib/tracking/calendarMarks";
import { readMarkMode, rememberMarkMode } from "../../src/lib/tracking/markModes";
import { dayBounds } from "../../src/lib/tracking/tracking";
import * as tracking from "../../src/services/trackingApi";

vi.mock("../../src/services/trackingApi");

const t = ((key: string, values?: { value?: string }) =>
  values?.value ? `${key}:${values.value}` : key) as unknown as TFunction;
const DAYS = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"];

/** A completed workout at local noon of a day. */
const mark = (day: string, bodyAreas: Record<string, number>, cardio = false) => ({
  sessionId: `${day}-${Object.keys(bodyAreas).join()}`,
  plannedAt: new Date(`${day}T12:00`).toISOString(),
  cardio,
  bodyAreas,
});

describe("calendar day marks (US-25.4)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T15:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("marks a low mood, and leaves a day without a mood unmarked", async () => {
    vi.mocked(tracking.listJournal).mockResolvedValue([
      { date: DAYS[0], mood: 1, stress: null, sleepQuality: null },
      { date: DAYS[1], mood: null, stress: 3, sleepQuality: null },
      { date: DAYS[2], mood: 5, stress: null, sleepQuality: null },
    ]);
    const marks = await loadDayMarks("mood", DAYS, t);
    expect(Object.keys(marks)).toEqual([DAYS[0], DAYS[2]]);
    expect(marks[DAYS[0]]).toEqual({
      symbol: "1",
      label: "calendarSurface.marks.mood:journal.scales.mood.1",
      tone: "warning",
    });
    expect(marks[DAYS[2]].tone).toBe("success");
  });

  it("asks once for the whole range", async () => {
    vi.mocked(tracking.listSessionMarks).mockResolvedValue([]);
    await loadDayMarks("active", DAYS, t);
    expect(tracking.listSessionMarks).toHaveBeenCalledTimes(1);
    expect(tracking.listSessionMarks).toHaveBeenCalledWith({
      from: dayBounds(DAYS[0]).from,
      to: dayBounds(DAYS[3]).to,
    });
  });

  it("marks past days without a workout, but not today or days to come", async () => {
    vi.mocked(tracking.listSessionMarks).mockResolvedValue([mark(DAYS[1], { chest: 1 })]);
    const marks = await loadDayMarks("active", DAYS, t);
    expect(marks[DAYS[0]].symbol).toBe("–");
    expect(marks[DAYS[1]].symbol).toBe("✓");
    expect(marks).not.toHaveProperty(DAYS[2]);
    expect(marks).not.toHaveProperty(DAYS[3]);
  });

  it("counts a day as cardio if any of its workouts had cardio", async () => {
    vi.mocked(tracking.listSessionMarks).mockResolvedValue([
      mark(DAYS[0], { chest: 3 }),
      mark(DAYS[1], { chest: 3 }),
      mark(DAYS[1], { legs: 1 }, true),
    ]);
    const marks = await loadDayMarks("cardio", DAYS, t);
    expect(marks[DAYS[0]].symbol).toBe("–");
    expect(marks[DAYS[1]].symbol).toBe("✓");
  });

  it("names the three areas with most sets, ties in fixed order, and counts the rest", async () => {
    vi.mocked(tracking.listSessionMarks).mockResolvedValue([
      mark(DAYS[0], { legs: 2, other: 1, chest: 2 }),
      mark(DAYS[0], { back: 5, other: 2 }),
    ]);
    const marks = await loadDayMarks("bodyArea", DAYS, t);
    const area = (key: string, form: string) => `calendarSurface.marks.areas.${key}.${form}`;
    expect(marks[DAYS[0]].symbol).toBe(
      `${area("back", "short")} ${area("other", "short")} ${area("chest", "short")} +1`,
    );
    expect(marks[DAYS[0]].label).toBe(
      ["back", "other", "chest", "legs"].map((key) => area(key, "name")).join(", "),
    );
    expect(marks).not.toHaveProperty(DAYS[1]);
  });

  it("bounds a day by the local clock, also when the clocks change", () => {
    for (const day of ["2026-03-29", "2026-10-25", "2026-12-31"]) {
      const { from, to } = dayBounds(day);
      const [year, month, date] = day.split("-").map(Number);
      expect(new Date(from)).toEqual(new Date(year, month - 1, date));
      expect(new Date(to).getTime() + 1).toBe(new Date(year, month - 1, date + 1).getTime());
    }
  });

  it("remembers the choice and ignores an unknown one", () => {
    expect(readMarkMode()).toBe("workouts");
    rememberMarkMode("cardio");
    expect(readMarkMode()).toBe("cardio");
    localStorage.setItem("fitvibe:calendar-marks", "gone");
    expect(readMarkMode()).toBe("workouts");
  });
});
