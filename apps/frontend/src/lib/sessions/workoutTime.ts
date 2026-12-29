import type { useTranslation } from "react-i18next";
import { localDateTimeToIso, SESSION_DURATION_LIMITS } from "../scheduling/sessionSchedule";

/** When a workout was done, as typed: its day, start time and length in minutes. */
export interface WorkoutTimeInputs {
  day: string;
  time: string;
  length: string;
}

type Translate = ReturnType<typeof useTranslation>["t"];

/** The start and length of a workout that has begun, or what is wrong with them. */
export function readWorkoutTime(
  { day, time, length }: WorkoutTimeInputs,
  t: Translate,
): { start: string; minutes: number } | { error: string } {
  const start = localDateTimeToIso(day, time);
  if (!start) {
    return { error: t("calendarSurface.schedule.errors.invalid") };
  }
  if (new Date(start).getTime() > Date.now()) {
    return { error: t("logSurface.errors.future") };
  }
  const minutes = Number(length);
  const { min, max } = SESSION_DURATION_LIMITS;
  if (!Number.isInteger(minutes) || minutes < min || minutes > max) {
    return { error: t("calendarSurface.schedule.errors.invalidDuration", { min, max }) };
  }
  return { start, minutes };
}
