import type { TrainingStatus } from "../../components/composites/TrainingSurface";

/** What the month view shows on its days (US-25.4). */
export const CALENDAR_MARK_MODES = ["workouts", "mood", "active", "cardio", "bodyArea"] as const;
export type CalendarMarkMode = (typeof CALENDAR_MARK_MODES)[number];

export interface DayMark {
  /** Short text in the cell, so the mark never depends on its colour. */
  symbol: string;
  /** The same in words, for screen readers. */
  label: string;
  tone: TrainingStatus;
}

const STORAGE_KEY = "fitvibe:calendar-marks";

/** The device remembers the choice; without storage it lasts for the visit. */
export function readMarkMode(): CalendarMarkMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return CALENDAR_MARK_MODES.find((mode) => mode === stored) ?? "workouts";
  } catch {
    return "workouts";
  }
}

export function rememberMarkMode(mode: CalendarMarkMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Storage can be full or blocked.
  }
}
