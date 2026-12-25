import type { Request, Response } from "express";
import { db } from "../../db/connection.js";
import { timeRangeSchema } from "../../utils/days.js";
import { HttpError, requireUserId } from "../../utils/http.js";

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
 * decide, never its name. One query, however many days are shown.
 */
export async function listSessionMarks(
  userId: string,
  from: string,
  to: string,
): Promise<SessionMark[]> {
  const result = await db.raw<{
    rows: Array<{
      id: string;
      planned_at: Date;
      type_code: string | null;
      muscle_group: string | null;
      sets: string;
    }>;
  }>(
    `SELECT s.id, s.planned_at, e.type_code, e.muscle_group, COUNT(es.id) AS sets
       FROM sessions s
       JOIN session_exercises se ON se.session_id = s.id
       JOIN exercise_sets es ON es.session_exercise_id = se.id AND es.status = 'completed'
       LEFT JOIN exercises e ON e.id = se.exercise_id
      WHERE s.owner_id = ? AND s.status = 'completed' AND s.deleted_at IS NULL
        AND s.planned_at BETWEEN ? AND ?
      GROUP BY s.id, s.planned_at, e.type_code, e.muscle_group
      ORDER BY s.planned_at, s.id`,
    [userId, from, to],
  );
  const marks = new Map<string, SessionMark>();
  for (const row of result.rows) {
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

/** GET /sessions/marks?from&to */
export async function listSessionMarksHandler(req: Request, res: Response): Promise<void> {
  const userId = requireUserId(req);
  const range = timeRangeSchema.safeParse(req.query);
  if (!range.success) {
    throw new HttpError(400, "INVALID_RANGE", "INVALID_RANGE", range.error.flatten());
  }
  res.json({ marks: await listSessionMarks(userId, range.data.from, range.data.to) });
}
