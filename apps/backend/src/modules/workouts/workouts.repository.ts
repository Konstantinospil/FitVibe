import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { whereActiveAccount, whereNoBlockBetween } from "../common/visibility.query.js";
import type {
  GlobalWorkoutRow,
  WorkoutDetail,
  WorkoutListScope,
  WorkoutTemplateRow,
  WorkoutVisibility,
} from "./workouts.types.js";

export const WORKOUT_TEMPLATES_TABLE = "workout_templates";

function executor(trx?: Knex.Transaction): Knex | Knex.Transaction {
  return trx ?? db;
}

/** A workout joined with what its card needs: owner, planned length and contents. */
export type WorkoutCardRow = (WorkoutTemplateRow | GlobalWorkoutRow) & {
  description?: string | null;
  owner_username: string;
  owner_display_name: string;
  planned_duration_min: number;
  exercise_count: string | number;
  type_codes: string[] | null;
};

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

/** Whether an active training program uses one of these workouts (ADR-081 §4). */
async function isUsedByProgram(workoutIds: string[], trx: Knex.Transaction): Promise<boolean> {
  const use = (await trx("program_sessions as ps")
    .join("program_variants as v", "v.id", "ps.variant_id")
    .join("programs as g", "g.id", "v.program_id")
    .whereIn("ps.template_id", workoutIds)
    .whereNull("g.archived_at")
    .first("ps.id")) as { id: string } | undefined;
  return use !== undefined;
}

/**
 * Archives the active workouts that match, or refuses with 409 when a training
 * program needs one. Locking them first keeps a program that is being saved from
 * adding one in between.
 */
async function archiveUnusedWorkouts(
  filter: Partial<Pick<WorkoutTemplateRow, "id" | "owner_id" | "source_session_id">>,
  trx: Knex.Transaction,
): Promise<number> {
  const rows = await trx<WorkoutTemplateRow>(WORKOUT_TEMPLATES_TABLE)
    .where(filter)
    .whereNull("archived_at")
    .forUpdate()
    .select("id");
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) {
    return 0;
  }
  if (await isUsedByProgram(ids, trx)) {
    throw new HttpError(409, "E.WORKOUT.IN_USE", "A training program uses this workout");
  }
  const timestamp = new Date().toISOString();
  return trx(WORKOUT_TEMPLATES_TABLE)
    .whereIn("id", ids)
    .update({ archived_at: timestamp, updated_at: timestamp });
}

export async function archiveWorkout(id: string, ownerId: string): Promise<number> {
  return db.transaction((trx) => archiveUnusedWorkouts({ id, owner_id: ownerId }, trx));
}

/**
 * Archives the workout saved from a session, in the caller's transaction, when the
 * session is deleted (ADR-052). A workout in a training program refuses it (ADR-081).
 */
export async function archiveWorkoutsForSession(
  sourceSessionId: string,
  trx: Knex.Transaction,
): Promise<number> {
  return archiveUnusedWorkouts({ source_session_id: sourceSessionId }, trx);
}

/**
 * Active workouts with everything a card shows. For another athlete, only public
 * workouts by active accounts whose source session still exists, with no block
 * either way between the two (ADR-052). Global workouts are for everyone (ADR-086).
 */
function cardQuery(viewerId: string): Knex.QueryBuilder {
  return (
    db(`${WORKOUT_TEMPLATES_TABLE} as w`)
      .leftJoin("sessions as s", "s.id", "w.source_session_id")
      .leftJoin("users as u", "u.id", "w.owner_id")
      .leftJoin("profiles as p", "p.user_id", "w.owner_id")
      .whereNull("w.archived_at")
      .whereNull("s.deleted_at")
      // A program's copies belong to that program, not to the Library (ADR-086).
      .where((own) => void own.whereNull("w.owner_id").orWhereNotNull("w.source_session_id"))
      .where((visible) => {
        visible
          .where("w.owner_id", viewerId)
          .orWhereNull("w.owner_id")
          .orWhere((other) => {
            other.where("w.visibility", "public");
            whereActiveAccount(other, "u");
            whereNoBlockBetween(other, viewerId, "w.owner_id");
          });
      })
  );
}

/** Leaves out exercises added while training after the workout was saved (ADR-052 §3). */
const PART_OF_WORKOUT = "NOT (se.source = 'added' AND se.created_at > w.created_at)";

/** Built per query, so importing this module needs no database connection. */
function cardColumns(): Array<string | Knex.Raw> {
  return [
    "w.*",
    "p.alias as owner_username",
    "u.display_name as owner_display_name",
    db.raw("COALESCE(w.planned_duration_min, s.planned_duration_min) AS planned_duration_min"),
    db.raw(
      `COALESCE(jsonb_array_length(w.structure->'exercises'),
         (SELECT COUNT(*) FROM session_exercises se
           WHERE se.session_id = s.id AND ${PART_OF_WORKOUT})) AS exercise_count`,
    ),
    db.raw(
      `(SELECT array_agg(DISTINCT e.main_vibe ORDER BY e.main_vibe)
        FROM exercises e
       WHERE e.id IN (
         SELECT se.exercise_id FROM session_exercises se
          WHERE se.session_id = s.id AND ${PART_OF_WORKOUT}
         UNION ALL
         SELECT (item->>'exercise_id')::uuid
           FROM jsonb_array_elements(w.structure->'exercises') AS item
       )) AS type_codes`,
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
  } else if (scope === "public") {
    scoped.where("w.visibility", "public").whereNotNull("w.owner_id");
  } else {
    scoped.whereNull("w.owner_id");
  }

  const [rows, countRow] = await Promise.all([
    scoped
      .clone()
      .select(cardColumns())
      .orderBy(scope === "global" ? "w.name" : "w.created_at", scope === "global" ? "asc" : "desc")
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

/** The cards of those of these workouts that the viewer may see. */
export async function findVisibleWorkoutCards(
  viewerId: string,
  ids: string[],
): Promise<WorkoutCardRow[]> {
  return (await cardQuery(viewerId).whereIn("w.id", ids).select(cardColumns())) as WorkoutCardRow[];
}

/** How many exercises a session holds; a workout needs at least one (US-4.6-AC01). */
export async function countSessionExercises(sessionId: string): Promise<number> {
  const row = await db("session_exercises")
    .where({ session_id: sessionId })
    .count<{ count: string }[]>({ count: "id" })
    .first();
  return Number(row?.count ?? 0);
}

/** What a global workout shows about its exercises, by exercise id. */
export async function findWorkoutExercises(
  exerciseIds: string[],
): Promise<
  Map<
    string,
    Pick<WorkoutDetail["exercises"][number], "name" | "typeCode" | "distanceProfile" | "measure">
  >
> {
  const rows = await db("exercises")
    .whereIn("id", exerciseIds)
    .select<
      Array<
        { id: string } & Pick<
          WorkoutDetail["exercises"][number],
          "name" | "typeCode" | "distanceProfile" | "measure"
        >
      >
    >("id", "name", "main_vibe as typeCode", "distance_profile as distanceProfile", "measure");
  return new Map(rows.map(({ id, ...exercise }) => [id, exercise] as const));
}

/** Exercise type codes by exercise id, for the planned structure's labels. */
export async function findExerciseTypeCodes(exerciseIds: string[]): Promise<Map<string, string>> {
  if (exerciseIds.length === 0) {
    return new Map();
  }
  const rows = await db<{ id: string; main_vibe: string }>("exercises")
    .whereIn("id", exerciseIds)
    .select("id", "main_vibe");
  return new Map(rows.map((row) => [row.id, row.main_vibe] as const));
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
