import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import type { WorkoutListScope, WorkoutTemplateRow, WorkoutVisibility } from "./workouts.types.js";

export const WORKOUT_TEMPLATES_TABLE = "workout_templates";

function executor(trx?: Knex.Transaction): Knex | Knex.Transaction {
  return trx ?? db;
}

/** A workout joined with what its card needs: owner, planned length and contents. */
export interface WorkoutCardRow extends WorkoutTemplateRow {
  owner_username: string;
  owner_display_name: string;
  planned_duration_min: number;
  exercise_count: string | number;
  type_codes: string[] | null;
}

export async function insertWorkout(
  row: Pick<WorkoutTemplateRow, "id" | "owner_id" | "source_session_id" | "name" | "visibility">,
  trx?: Knex.Transaction,
): Promise<WorkoutTemplateRow> {
  const [created] = await executor(trx)<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .insert(row)
    .returning("*");
  return created;
}

/** The active (not archived) workout saved from a session, if any. */
export async function findActiveWorkoutBySource(
  sourceSessionId: string,
  trx?: Knex.Transaction,
): Promise<WorkoutTemplateRow | undefined> {
  return executor(trx)<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .where({ source_session_id: sourceSessionId })
    .whereNull("archived_at")
    .first();
}

export async function findActiveWorkoutById(
  id: string,
  trx?: Knex.Transaction,
): Promise<WorkoutTemplateRow | undefined> {
  return executor(trx)<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .where({ id })
    .whereNull("archived_at")
    .first();
}

export async function updateWorkout(
  id: string,
  ownerId: string,
  changes: { name?: string; visibility?: WorkoutVisibility },
): Promise<WorkoutTemplateRow | undefined> {
  const [updated] = await db<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .where({ id, owner_id: ownerId })
    .whereNull("archived_at")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .returning("*");
  return updated;
}

export async function archiveWorkout(id: string, ownerId: string): Promise<number> {
  const timestamp = new Date().toISOString();
  return db(WORKOUT_TEMPLATES_TABLE)
    .where({ id, owner_id: ownerId })
    .whereNull("archived_at")
    .update({ archived_at: timestamp, updated_at: timestamp });
}

/**
 * Archives the workout saved from a session, in the caller's transaction, when the
 * session is deleted (ADR-052).
 */
export async function archiveWorkoutsForSession(
  sourceSessionId: string,
  trx: Knex.Transaction,
): Promise<number> {
  const timestamp = new Date().toISOString();
  return trx(WORKOUT_TEMPLATES_TABLE)
    .where({ source_session_id: sourceSessionId })
    .whereNull("archived_at")
    .update({ archived_at: timestamp, updated_at: timestamp });
}

/**
 * Active workouts with everything a card shows. For another athlete, only public
 * workouts by active accounts whose source session still exists, with no block
 * either way between the two (ADR-052).
 */
function cardQuery(viewerId: string): Knex.QueryBuilder {
  return db(`${WORKOUT_TEMPLATES_TABLE} as w`)
    .join("sessions as s", "s.id", "w.source_session_id")
    .join("users as u", "u.id", "w.owner_id")
    .join("profiles as p", "p.user_id", "w.owner_id")
    .whereNull("w.archived_at")
    .whereNull("s.deleted_at")
    .where((visible) => {
      visible.where("w.owner_id", viewerId).orWhere((other) => {
        other
          .where("w.visibility", "public")
          .where("u.status", "active")
          .whereNull("u.deleted_at")
          .whereNotExists(
            db("user_blocks as b")
              .select(1)
              .where((pair) => {
                pair
                  .where((ab) => {
                    ab.where("b.blocker_id", viewerId).whereRaw("b.blocked_id = w.owner_id");
                  })
                  .orWhere((ba) => {
                    ba.where("b.blocked_id", viewerId).whereRaw("b.blocker_id = w.owner_id");
                  });
              }),
          );
      });
    });
}

/** Built per query, so importing this module needs no database connection. */
function cardColumns(): Array<string | Knex.Raw> {
  return [
    "w.*",
    "p.alias as owner_username",
    "u.display_name as owner_display_name",
    "s.planned_duration_min",
    db.raw(
      "(SELECT COUNT(*) FROM session_exercises se WHERE se.session_id = s.id) AS exercise_count",
    ),
    db.raw(
      `(SELECT array_agg(DISTINCT e.type_code ORDER BY e.type_code)
        FROM session_exercises se
        JOIN exercises e ON e.id = se.exercise_id
       WHERE se.session_id = s.id AND e.type_code IS NOT NULL) AS type_codes`,
    ),
  ];
}

export async function listWorkoutCards(
  viewerId: string,
  scope: WorkoutListScope,
  limit: number,
  offset: number,
): Promise<{ rows: WorkoutCardRow[]; total: number }> {
  const scoped = cardQuery(viewerId);
  if (scope === "mine") {
    scoped.where("w.owner_id", viewerId);
  } else {
    scoped.where("w.visibility", "public");
  }

  const [rows, countRow] = await Promise.all([
    scoped
      .clone()
      .select(cardColumns())
      .orderBy("w.created_at", "desc")
      .orderBy("w.id", "asc")
      .limit(limit)
      .offset(offset) as Promise<WorkoutCardRow[]>,
    scoped.clone().count<{ count: string }[]>({ count: "w.id" }).first(),
  ]);
  return { rows, total: Number(countRow?.count ?? 0) };
}

/** One workout's card if the viewer may see it; `undefined` otherwise. */
export async function findVisibleWorkoutCard(
  viewerId: string,
  id: string,
): Promise<WorkoutCardRow | undefined> {
  return (await cardQuery(viewerId).where("w.id", id).select(cardColumns()).first()) as
    WorkoutCardRow | undefined;
}

/** How many exercises a session holds; a workout needs at least one (US-4.6-AC01). */
export async function countSessionExercises(sessionId: string): Promise<number> {
  const row = await db("session_exercises")
    .where({ session_id: sessionId })
    .count<{ count: string }[]>({ count: "id" })
    .first();
  return Number(row?.count ?? 0);
}

/** Exercise type codes by exercise id, for the planned structure's labels. */
export async function findExerciseTypeCodes(exerciseIds: string[]): Promise<Map<string, string>> {
  if (exerciseIds.length === 0) {
    return new Map();
  }
  const rows = await db<{ id: string; type_code: string | null }>("exercises")
    .whereIn("id", exerciseIds)
    .select("id", "type_code");
  return new Map(rows.flatMap((row) => (row.type_code ? [[row.id, row.type_code] as const] : [])));
}

/** The active workout saved from each of these sessions, keyed by session id. */
export async function findActiveWorkoutsBySources(
  sourceSessionIds: string[],
): Promise<Map<string, Pick<WorkoutTemplateRow, "id" | "name">>> {
  if (sourceSessionIds.length === 0) {
    return new Map();
  }
  const rows = await db<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .whereIn("source_session_id", sourceSessionIds)
    .whereNull("archived_at")
    .select("id", "name", "source_session_id");
  return new Map(rows.map((row) => [row.source_session_id, { id: row.id, name: row.name }]));
}
