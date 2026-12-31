import { v4 as uuidv4 } from "uuid";
import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import {
  markGamificationStale,
  scheduleGamificationReconciliation,
} from "../points/gamification-projection.service.js";
import { findAddableExercise } from "./sessions.execution.service.js";
import {
  EMPTY_SET_METRICS,
  normalizeHeartRate,
  normalizeSetMetrics,
} from "./sessions.normalization.js";
import { performedTimes } from "./sessions.schedule.js";
import {
  getSessionWithDetails,
  PLANNED_SET_COLUMNS,
  refreshSessionSummary,
} from "./sessions.repository.js";
import { assertSetsFitMeasure } from "./sessions.measure.js";
import type { Session, SessionSetPlannedValues, SessionWithExercises } from "./sessions.types.js";

/**
 * Correcting a finished workout (ADR-073). One request names only what changes and
 * is saved as a whole or not at all. The workout stays completed, so its share, nods,
 * comments and link stay; its points are recalculated. What was planned never
 * changes: planned work that wasn't done is marked as skipped, not removed.
 */

/** Performed values of a set; the rest and notes of an existing set are kept. */
export interface CorrectedSetValues extends Omit<SessionSetPlannedValues, "rest_sec"> {
  heart_rate_bpm?: number | null;
}

export interface CorrectSessionDTO {
  /** When the workout began, and how long it was without its pauses. */
  performed?: { started_at: string; duration_min: number };
  sets?: Array<CorrectedSetValues & { id: string; status: "completed" | "skipped" }>;
  added_sets?: Array<CorrectedSetValues & { exercise_row_id: string }>;
  added_exercises?: Array<{ exercise_id: string; sets: CorrectedSetValues[] }>;
  removed_set_ids?: string[];
  removed_exercise_row_ids?: string[];
}

type CompletedSession = Pick<
  Session,
  "id" | "status" | "planned_at" | "started_at" | "completed_at" | "paused_seconds"
>;

type ExerciseRow = {
  id: string;
  order_index: number;
  block_id: string | null;
  source: string;
  has_target: boolean;
};

type SetRow = {
  id: string;
  session_exercise_id: string;
  order_index: number;
  status: string;
  source: string;
  has_target: boolean;
};

const plannedWork = (what: string) =>
  new HttpError(
    422,
    "E.SESSION.PLANNED_WORK",
    `${what} was planned: mark its sets as skipped instead of removing it`,
  );

const notInWorkout = (what: "SET" | "EXERCISE") =>
  new HttpError(404, `E.SESSION.${what}_NOT_FOUND`, "Not found in this workout");

function performedColumns(values: CorrectedSetValues, context: string) {
  const { reps, weight_kg, distance_m, duration_sec, rpe } = normalizeSetMetrics(values, context);
  return {
    reps,
    weight_kg,
    distance_m,
    duration_sec,
    rpe,
    heart_rate_bpm: normalizeHeartRate(values.heart_rate_bpm, context),
  };
}

async function lockCompletedSession(
  trx: Knex.Transaction,
  userId: string,
  sessionId: string,
): Promise<CompletedSession> {
  const session = (await trx("sessions")
    .where({ id: sessionId, owner_id: userId })
    .whereNull("deleted_at")
    .forUpdate()
    .first("id", "status", "planned_at", "started_at", "completed_at", "paused_seconds")) as
    CompletedSession | undefined;
  if (!session) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  if (session.status !== "completed") {
    throw new HttpError(
      409,
      "E.SESSION.NOT_COMPLETED",
      "Only a completed workout can be corrected",
    );
  }
  return session;
}

/** New start and end. A logged workout moves in the calendar too: it was never planned. */
function correctedTimes(
  session: CompletedSession,
  performed: NonNullable<CorrectSessionDTO["performed"]>,
) {
  const times = performedTimes(
    performed.started_at,
    performed.duration_min,
    new Date(),
    session.paused_seconds,
  );
  const logged =
    session.started_at &&
    new Date(session.started_at).getTime() === new Date(session.planned_at).getTime();
  return {
    ...times,
    ...(logged
      ? { planned_at: times.started_at, planned_duration_min: performed.duration_min }
      : {}),
  };
}

async function loadStructure(trx: Knex.Transaction, sessionId: string) {
  const exercises = (await trx("session_exercises as se")
    .where({ "se.session_id": sessionId })
    .select(
      "se.id",
      "se.order_index",
      "se.block_id",
      "se.source",
      trx.raw(
        "EXISTS (SELECT 1 FROM planned_exercise_attributes p WHERE p.session_exercise_id = se.id) AS has_target",
      ),
    )) as ExerciseRow[];
  const sets = (await trx("exercise_sets as s")
    .join("session_exercises as se", "se.id", "s.session_exercise_id")
    .where({ "se.session_id": sessionId })
    .select(
      "s.id",
      "s.session_exercise_id",
      "s.order_index",
      "s.status",
      "s.source",
      trx.raw(
        `num_nonnulls(${PLANNED_SET_COLUMNS.map((column) => `s.${column}`).join(", ")}) > 0 AS has_target`,
      ),
    )) as SetRow[];
  return {
    exercises: new Map(exercises.map((row) => [row.id, row])),
    sets: new Map(sets.map((row) => [row.id, row])),
  };
}

/** Work the athlete added themselves, or logged without a target, may go; planned work stays. */
function assertRemovable(
  dto: CorrectSessionDTO,
  { exercises, sets }: Awaited<ReturnType<typeof loadStructure>>,
) {
  const planned = (row: { source: string; has_target: boolean }) =>
    row.has_target && row.source !== "added";
  for (const id of dto.removed_set_ids ?? []) {
    const set = sets.get(id);
    if (!set) {
      throw notInWorkout("SET");
    }
    // Every member of a block keeps one set per round (ADR-046).
    if (planned(set) || exercises.get(set.session_exercise_id)?.block_id) {
      throw plannedWork("This set");
    }
  }
  for (const id of dto.removed_exercise_row_ids ?? []) {
    const exercise = exercises.get(id);
    if (!exercise) {
      throw notInWorkout("EXERCISE");
    }
    const own = [...sets.values()].filter((set) => set.session_exercise_id === id);
    if (exercise.block_id || planned(exercise) || own.some(planned)) {
      throw plannedWork("This exercise");
    }
  }
}

const highest = (orders: number[]) => Math.max(0, ...orders);

async function insertSets(
  trx: Knex.Transaction,
  exerciseRowId: string,
  firstOrder: number,
  sets: CorrectedSetValues[],
) {
  if (sets.length === 0) {
    return;
  }
  const createdAt = new Date().toISOString();
  await trx("exercise_sets").insert(
    sets.map((values, index) => ({
      id: uuidv4(),
      session_exercise_id: exerciseRowId,
      order_index: firstOrder + index,
      status: "completed",
      source: "added",
      ...performedColumns(values, `added set #${index + 1}`),
      created_at: createdAt,
    })),
  );
}

async function applyCorrection(
  trx: Knex.Transaction,
  userId: string,
  sessionId: string,
  dto: CorrectSessionDTO,
): Promise<void> {
  const structure = await loadStructure(trx, sessionId);
  assertRemovable(dto, structure);
  const now = new Date().toISOString();

  const redone = new Set<string>();
  for (const { id, status, ...values } of dto.sets ?? []) {
    const set = structure.sets.get(id);
    if (!set) {
      throw notInWorkout("SET");
    }
    const performed = performedColumns(values, "set");
    const completed = status === "completed";
    if (!completed && Object.values(performed).some((value) => value !== null)) {
      throw new HttpError(
        422,
        "E.SESSION.INVALID_SET",
        "set: a skipped set cannot have performed values",
      );
    }
    await trx("exercise_sets")
      .where({ id })
      .update({
        status,
        ...performed,
        ...(completed ? {} : { ...EMPTY_SET_METRICS, recorded_at: null, work_sec: null }),
      });
    if (completed && set.status !== "completed") {
      redone.add(set.session_exercise_id);
    }
  }

  const added = new Map<string, CorrectedSetValues[]>();
  for (const { exercise_row_id: rowId, ...values } of dto.added_sets ?? []) {
    const exercise = structure.exercises.get(rowId);
    if (!exercise) {
      throw notInWorkout("EXERCISE");
    }
    if (exercise.block_id) {
      throw new HttpError(
        422,
        "E.SESSION.BLOCK_ROUNDS",
        "An exercise of a block has one set per round",
      );
    }
    added.set(rowId, [...(added.get(rowId) ?? []), values]);
    redone.add(rowId);
  }
  for (const [rowId, sets] of added) {
    const last = highest(
      [...structure.sets.values()]
        .filter((set) => set.session_exercise_id === rowId)
        .map((set) => set.order_index),
    );
    await insertSets(trx, rowId, last + 1, sets);
  }
  // Doing a set of a skipped exercise after all brings the exercise back.
  await trx("session_exercises")
    .whereIn("id", [...redone])
    .update({ status: "planned", updated_at: now });

  if (dto.removed_set_ids?.length) {
    await trx("exercise_sets").whereIn("id", dto.removed_set_ids).del();
  }
  if (dto.removed_exercise_row_ids?.length) {
    await trx("session_exercises").whereIn("id", dto.removed_exercise_row_ids).del();
  }

  let order = highest([...structure.exercises.values()].map((row) => row.order_index));
  for (const { exercise_id: exerciseId, sets } of dto.added_exercises ?? []) {
    const exercise = await findAddableExercise(trx, userId, exerciseId);
    const rowId = uuidv4();
    order += 1;
    await trx("session_exercises").insert({
      id: rowId,
      session_id: sessionId,
      exercise_id: exercise.id,
      exercise_name: exercise.name,
      order_index: order,
      status: "planned",
      source: "added",
      created_at: now,
      updated_at: now,
    });
    await insertSets(trx, rowId, 1, sets);
  }
}

export async function correctOne(
  userId: string,
  sessionId: string,
  dto: CorrectSessionDTO,
): Promise<SessionWithExercises> {
  const { previous, corrected } = await db.transaction(async (trx) => {
    const session = await lockCompletedSession(trx, userId, sessionId);
    const times = dto.performed ? correctedTimes(session, dto.performed) : {};
    await applyCorrection(trx, userId, sessionId, dto);
    await assertSetsFitMeasure(trx, sessionId);
    await trx("sessions")
      .where({ id: sessionId })
      .update({
        ...times,
        points: null,
        gamification_rebuild_required: true,
        updated_at: new Date().toISOString(),
      });
    await markGamificationStale(userId, true, trx);

    const saved = await getSessionWithDetails(sessionId, userId, {}, trx);
    if (!saved) {
      throw new HttpError(500, "E.SESSION.UPDATE_FAILED", "SESSION_UPDATE_FAILED");
    }
    return { previous: session, corrected: saved };
  });

  await refreshSessionSummary();
  scheduleGamificationReconciliation(userId, sessionId, true);

  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action: "correct",
    entityId: sessionId,
    metadata: {
      changes: dto,
      previous_started_at: previous.started_at ?? null,
      previous_completed_at: previous.completed_at ?? null,
    },
  });

  return corrected;
}
