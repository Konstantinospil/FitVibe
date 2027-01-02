import type { BodyPart, VibeCode } from "@fitvibe/contracts";
import { listCompletedSets } from "./sessions.marks.repository.js";

/** Exercises with this main Vibe count as cardio (ADR-085). */
const CARDIO_VIBE: VibeCode = "endurance";

const OTHER = "other";
export type BodyArea = BodyPart | typeof OTHER;

export interface SessionMark {
  sessionId: string;
  /** The session's place in the calendar; the device decides which day that is. */
  plannedAt: string;
  cardio: boolean;
  /** Completed sets per body area; only areas that were trained. */
  bodyAreas: Partial<Record<BodyArea, number>>;
}

/**
 * Completed workouts with at least one completed set in a range, with what the
 * calendar marks (US-25.4-AC01). Only the exercise's main Vibe and main body part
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
    const area = row.main_body_part ?? OTHER;
    mark.cardio ||= row.main_vibe === CARDIO_VIBE;
    mark.bodyAreas[area] = (mark.bodyAreas[area] ?? 0) + Number(row.sets);
    marks.set(row.id, mark);
  }
  return [...marks.values()];
}
