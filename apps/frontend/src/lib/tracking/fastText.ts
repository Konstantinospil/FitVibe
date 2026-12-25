import type { TFunction } from "i18next";
import { TRAINING_TIME_UNITS } from "../../config/trainingSurfaces";
import type { Fast } from "../../services/trackingApi";

const { millisecondsPerMinute, minutesPerHour } = TRAINING_TIME_UNITS;

/** How long a fast took, or has taken until now, in hours and minutes. */
export function fastLength(t: TFunction, fast: Fast, now: number): string {
  const end = fast.endedAt ? Date.parse(fast.endedAt) : now;
  const minutes = Math.max(
    0,
    Math.floor((end - Date.parse(fast.startedAt)) / millisecondsPerMinute),
  );
  return t("fasting.length", {
    hours: Math.floor(minutes / minutesPerHour),
    minutes: minutes % minutesPerHour,
  });
}

/** From when to when, in the athlete's time zone. */
export function fastSpan(t: TFunction, fast: Fast, language: string): string {
  const format = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });
  const start = format.format(new Date(fast.startedAt));
  return fast.endedAt
    ? t("fasting.span", { start, end: format.format(new Date(fast.endedAt)) })
    : t("fasting.since", { start });
}
