import { db } from "../../db/connection.js";

/** The completed sets of one workout for one kind of exercise. */
export interface CompletedSetsRow {
  id: string;
  planned_at: Date;
  type_code: string | null;
  muscle_group: string | null;
  sets: string;
}

/**
 * Completed workouts with at least one completed set in a range, counted per
 * exercise type and muscle group. One query, however many days are shown.
 */
export async function listCompletedSets(
  userId: string,
  from: string,
  to: string,
): Promise<CompletedSetsRow[]> {
  const result = await db.raw<{ rows: CompletedSetsRow[] }>(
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
  return result.rows;
}
