import { listCompletedSets } from "./sessions.marks.repository.js";

/** Exercise types that count as cardio (ADR-065). */
const CARDIO_TYPES: ReadonlySet<string | null> = new Set(["endurance", "cardio", "hiit"]);

/** Muscle groups of the exercise catalogue, in the order that breaks ties. */
export const BODY_AREAS = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "core",
  "legs",
  "full_body",
  "other",
] as const;
export type BodyArea = (typeof BODY_AREAS)[number];
const OTHER: BodyArea = "other";

export interface SessionMark {
  sessionId: string;
  /** The session's place in the calendar; the device decides which day that is. */
  plannedAt: string;
  cardio: boolean;
  /** Completed sets per body area; only areas that were trained. */
  bodyAreas: Partial<Record<BodyArea, number>>;
}

const toBodyArea = (muscleGroup: string | null): BodyArea =>
  BODY_AREAS.find((area) => area === muscleGroup?.trim().toLowerCase()) ?? OTHER;

/**
 * Completed workouts with at least one completed set in a range, with what the
 * calendar marks (US-25.4-AC01). Only the exercise's type and muscle group
 * decide, never its name.
 */
export async function listSessionMarks(
  userId: string,
  from: string,
  to: string,
): Promise<SessionMark[]> {
  const marks = new Map<string, SessionMark>();
  for (const row of await listCompletedSets(userId, from, to)) {
    const mark = marks.get(row.id) ?? {
      sessionId: row.id,
      plannedAt: row.planned_at.toISOString(),
      cardio: false,
      bodyAreas: {},
    };
    const area = toBodyArea(row.muscle_group);
    mark.cardio ||= CARDIO_TYPES.has(row.type_code);
    mark.bodyAreas[area] = (mark.bodyAreas[area] ?? 0) + Number(row.sets);
    marks.set(row.id, mark);
  }
  return [...marks.values()];
}
