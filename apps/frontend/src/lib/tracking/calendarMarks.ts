import type { TFunction } from "i18next";
import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";
import { BODY_AREAS, bodyAreaNameKey } from "../../constants/bodyAreas";
import { listJournal, listSessionMarks, type SessionMark } from "../../services/trackingApi";
import { localDateKey } from "../scheduling/sessionSchedule";
import { dayBounds } from "./tracking";
import type { CalendarMarkMode, DayMark } from "./markModes";

/** The catalogue's areas, and one for exercises without a known area. */
const MARKED_AREAS: readonly string[] = [...BODY_AREAS, "other"];

const MIDDLE_MOOD = 3;

/** Mood has a number and a tint; a low mood is never shown as something wrong. */
const moodMark = (mood: number, t: TFunction): DayMark => ({
  symbol: String(mood),
  label: t("calendarSurface.marks.mood", { value: t(`journal.scales.mood.${mood}`) }),
  tone: mood > MIDDLE_MOOD ? "success" : mood < MIDDLE_MOOD ? "warning" : "default",
});

const yesNoMark = (yes: boolean, mode: "active" | "cardio", t: TFunction): DayMark => ({
  symbol: yes ? "✓" : "–",
  label: t(`calendarSurface.marks.${mode}.${yes ? "yes" : "no"}`),
  tone: yes ? "success" : "default",
});

/** The areas trained most, by completed sets; the rest is counted. */
function bodyAreaMark(marks: SessionMark[], t: TFunction): DayMark {
  const sets = new Map<string, number>();
  for (const { bodyAreas } of marks) {
    for (const [area, count] of Object.entries(bodyAreas)) {
      sets.set(area, (sets.get(area) ?? 0) + (count ?? 0));
    }
  }
  const areas = [...sets.keys()].sort(
    (a, b) => sets.get(b)! - sets.get(a)! || MARKED_AREAS.indexOf(a) - MARKED_AREAS.indexOf(b),
  );
  const shown = areas.slice(0, TRAINING_DATA_CONFIG.calendarBodyAreasShown);
  const rest = areas.length - shown.length;
  return {
    symbol: [
      ...shown.map((area) => t(`calendarSurface.marks.areas.${area}.short`)),
      ...(rest > 0 ? [`+${rest}`] : []),
    ].join(" "),
    label: areas.map((area) => t(bodyAreaNameKey(area))).join(", "),
    tone: "success",
  };
}

/**
 * The marks of the days on screen (US-25.4-AC01). Days to come carry none, and
 * neither does today while nothing is recorded. A past day without a mood stays
 * unmarked, which is not the same as a low mood.
 */
export async function loadDayMarks(
  mode: Exclude<CalendarMarkMode, "workouts">,
  days: readonly string[],
  t: TFunction,
): Promise<Record<string, DayMark>> {
  const [first, last] = [days[0], days[days.length - 1]];
  if (mode === "mood") {
    const entries = await listJournal({ from: first, to: last });
    return Object.fromEntries(
      entries.flatMap(({ date, mood }) => (mood === null ? [] : [[date, moodMark(mood, t)]])),
    );
  }

  const byDay = new Map<string, SessionMark[]>();
  const marks = await listSessionMarks({ from: dayBounds(first).from, to: dayBounds(last).to });
  for (const mark of marks) {
    const day = localDateKey(mark.plannedAt);
    byDay.set(day, [...(byDay.get(day) ?? []), mark]);
  }
  const today = localDateKey(new Date());
  return Object.fromEntries(
    days.flatMap((day): Array<[string, DayMark]> => {
      const trained = byDay.get(day) ?? [];
      if (mode === "bodyArea") {
        return trained.length > 0 ? [[day, bodyAreaMark(trained, t)]] : [];
      }
      const yes = mode === "active" ? trained.length > 0 : trained.some(({ cardio }) => cardio);
      return yes || day < today ? [[day, yesNoMark(yes, mode, t)]] : [];
    }),
  );
}
