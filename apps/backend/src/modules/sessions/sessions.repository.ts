import type { Knex } from "knex";
import { logger } from "../../config/logger.js";
import { db } from "../../db/connection.js";
import { whereActiveAccount, whereNoBlockBetween } from "../common/visibility.query.js";
import type { DistanceProfile, ExerciseMeasure } from "@fitvibe/contracts";
import { assertSetsFitMeasure } from "./sessions.measure.js";
import type { ScheduleWindow } from "./sessions.schedule.js";
import type {
  PaginatedResult,
  Session,
  SessionBlock,
  SessionBlockKind,
  SessionListItem,
  SessionExercise,
  SessionExerciseAttributes,
  SessionExerciseSet,
  IntakeKind,
  SessionIntake,
  SessionIntakeEntry,
  SessionPhoto,
  SessionQuery,
  SessionExerciseStatus,
  SessionSetPlannedValues,
  SessionSetSource,
  SessionSetStatus,
  SessionWithExercises,
} from "./sessions.types";
import { findActiveWorkoutBySource } from "../workouts/workouts.repository.js";

/** `media.target_type` of a workout photo (ADR-044). */
export const SESSION_PHOTO_TARGET = "session";

/** Where the owner reads a photo; a new upload has a new id, so a new URL. */
export const sessionPhotoUrl = (sessionId: string, photoId: string) =>
  `/api/v1/sessions/${sessionId}/photo/${photoId}`;

export interface SessionPhotoRow {
  id: string;
  storage_key: string;
  mime_type: string;
  bytes: number;
  created_at: Date | string;
}

/** The media rows of a session's photo; the unique index keeps it to one. */
export function sessionPhotoRows(
  sessionId: string,
  trx?: Knex.Transaction,
): Promise<SessionPhotoRow[]> {
  return executor(trx)("media")
    .where({ target_type: SESSION_PHOTO_TARGET, target_id: sessionId })
    .select<SessionPhotoRow[]>("id", "storage_key", "mime_type", "bytes", "created_at");
}

export async function findSessionPhoto(
  sessionId: string,
  trx?: Knex.Transaction,
): Promise<SessionPhoto | null> {
  const [row] = await sessionPhotoRows(sessionId, trx);
  return row
    ? {
        id: row.id,
        url: sessionPhotoUrl(sessionId, row.id),
        mime_type: row.mime_type,
        bytes: row.bytes,
        uploaded_at: toDateString(row.created_at) ?? "",
      }
    : null;
}

/** ADR-045: the athlete's water and food energy, one row per entry. */
export const INTAKE_TABLE = "session_intake_entries";

interface IntakeRow {
  id: string;
  kind: IntakeKind;
  amount: number;
  recorded_at: Date | string;
}

const toIntakeEntry = (row: IntakeRow): SessionIntakeEntry => ({
  id: row.id,
  kind: row.kind,
  amount: Number(row.amount),
  recorded_at: new Date(row.recorded_at).toISOString(),
});

/** The entries in the order they were recorded, with a total per kind. */
export async function findSessionIntake(
  sessionId: string,
  trx?: Knex.Transaction,
): Promise<SessionIntake> {
  const rows = (await executor(trx)(INTAKE_TABLE)
    .where({ session_id: sessionId })
    .orderBy([
      { column: "recorded_at", order: "asc" },
      { column: "created_at", order: "asc" },
    ])
    .select("id", "kind", "amount", "recorded_at")) as IntakeRow[];
  const entries = rows.map(toIntakeEntry);
  const total = (kind: IntakeKind) =>
    entries.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.amount, 0);
  return { entries, totals: { water_ml: total("water"), energy_kcal: total("energy") } };
}

interface SessionQueryOptions {
  includeDeleted?: boolean;
}

export interface SessionExerciseSetUpsert {
  id: string;
  order_index: number;
  status: SessionSetStatus;
  source: SessionSetSource;
  planned: SessionSetPlannedValues | null;
  reps?: number | null;
  weight_kg?: number | null;
  distance_m?: number | null;
  duration_sec?: number | null;
  rpe?: number | null;
  rest_sec?: number | null;
  heart_rate_bpm?: number | null;
  work_sec?: number | null;
  extras?: Record<string, unknown>;
  recorded_at?: string | null;
  notes?: string | null;
}

export interface SessionExerciseUpsertInput {
  id: string;
  exercise_id: string | null;
  /** ADR-046: the block (in the same structure) this exercise belongs to. */
  block_id: string | null;
  order_index: number;
  status: SessionExerciseStatus;
  source: SessionSetSource;
  notes: string | null;
  planned?: SessionExerciseAttributes | null;
  sets: SessionExerciseSetUpsert[];
}

/** ADR-046: an interval or circuit block to write with its session's exercises. */
export interface SessionBlockUpsertInput {
  id: string;
  kind: SessionBlockKind;
  name: string | null;
  rounds: number;
  work_sec: number | null;
  rest_sec: number | null;
  round_rest_sec: number | null;
}

/** A session's exercises and blocks; they are always replaced together. */
export interface SessionStructure {
  exercises: SessionExerciseUpsertInput[];
  blocks: SessionBlockUpsertInput[];
}

export const SESSION_BLOCKS_TABLE = "session_blocks";

/** Blocks in the order of their first member (ADR-046: a block has no order of its own). */
export async function findSessionBlocks(
  sessionId: string,
  trx?: Knex.Transaction,
): Promise<SessionBlock[]> {
  const rows = (await executor(trx)(`${SESSION_BLOCKS_TABLE} as b`)
    .join("session_exercises as se", "se.block_id", "b.id")
    .where("b.session_id", sessionId)
    .groupBy("b.id")
    .orderByRaw("MIN(se.order_index) ASC")
    .select(
      "b.id",
      "b.kind",
      "b.name",
      "b.rounds",
      "b.work_sec",
      "b.rest_sec",
      "b.round_rest_sec",
    )) as SessionBlock[];
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    name: row.name ?? null,
    rounds: row.rounds,
    work_sec: row.work_sec ?? null,
    rest_sec: row.rest_sec ?? null,
    round_rest_sec: row.round_rest_sec ?? null,
  }));
}

export interface RegionalTrainingLoadWindow {
  from: string | Date;
  to: string | Date;
}

export interface RegionalStrengthStimulus {
  region: "upper" | "lower" | "fullBody";
  completedAt: string;
  setCount: number;
  averageRpe: number | null;
}

function executor(trx?: Knex.Transaction) {
  return trx ?? db;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const numeric = Number(value);
  return Number.isNaN(numeric) ? null : numeric;
}

function toDateString(value: unknown): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    return value;
  }
  return undefined;
}

/** PostgreSQL's interval parser returns an object, not the duration string used by the API. */
type DatabaseInterval =
  | string
  | Partial<
      Record<"years" | "months" | "days" | "hours" | "minutes" | "seconds" | "milliseconds", number>
    >
  | null;

function toSessionInterval(value: DatabaseInterval): string | null {
  if (value === null || typeof value === "string") {
    return value;
  }
  const field = (name: keyof Exclude<DatabaseInterval, string | null>, unit: string) => {
    const amount = value[name] ?? 0;
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new Error(`Invalid persisted session interval field: ${name}`);
    }
    return amount ? `${amount}${unit}` : "";
  };
  // The session API only supports whole seconds. Never silently discard precision.
  if (value.milliseconds) {
    throw new Error("Persisted session interval has unsupported fractional seconds");
  }
  const date = field("years", "Y") + field("months", "M") + field("days", "D");
  const time = field("hours", "H") + field("minutes", "M") + field("seconds", "S");
  return `P${date}${time ? `T${time}` : date ? "" : "T0S"}`;
}

/** Columns of a set's prescription; all empty for a set without a target (ADR-042). */
export const PLANNED_SET_COLUMNS = [
  "planned_reps",
  "planned_weight_kg",
  "planned_distance_m",
  "planned_duration_sec",
  "planned_rpe",
  "planned_rest_sec",
] as const;

type PlannedSetColumns = Record<(typeof PLANNED_SET_COLUMNS)[number], number | string | null>;

/** The set's prescription, or null when no planned value is stored (ADR-042). */
function toPlannedSetValues(row: PlannedSetColumns): SessionSetPlannedValues | null {
  const planned: SessionSetPlannedValues = {
    reps: toNumber(row.planned_reps),
    weight_kg: toNumber(row.planned_weight_kg),
    distance_m: toNumber(row.planned_distance_m),
    duration_sec: toNumber(row.planned_duration_sec),
    rpe: toNumber(row.planned_rpe),
    rest_sec: toNumber(row.planned_rest_sec),
  };
  return Object.values(planned).some((value) => value !== null) ? planned : null;
}

function fromPlannedSetValues(planned: SessionSetPlannedValues | null): PlannedSetColumns {
  return {
    planned_reps: planned?.reps ?? null,
    planned_weight_kg: planned?.weight_kg ?? null,
    planned_distance_m: planned?.distance_m ?? null,
    planned_duration_sec: planned?.duration_sec ?? null,
    planned_rpe: planned?.rpe ?? null,
    planned_rest_sec: planned?.rest_sec ?? null,
  };
}

function normalizeExtras(extras: unknown): Record<string, unknown> {
  if (!extras || typeof extras !== "object" || Array.isArray(extras)) {
    return {};
  }
  return extras as Record<string, unknown>;
}

function isAttributesEmpty(attributes?: SessionExerciseAttributes | null): boolean {
  if (!attributes) {
    return true;
  }
  const { sets, reps, load, distance_m, duration, rpe, rest, extras } = attributes;
  const hasValues =
    (sets !== null && sets !== undefined) ||
    (reps !== null && reps !== undefined) ||
    (load !== null && load !== undefined) ||
    (distance_m !== null && distance_m !== undefined) ||
    (duration !== null && duration !== undefined && duration !== "") ||
    (rpe !== null && rpe !== undefined) ||
    (rest !== null && rest !== undefined && rest !== "") ||
    (extras && Object.keys(extras).length > 0);
  return !hasValues;
}

function buildAttributes(
  attributes: SessionExerciseAttributes | null | undefined,
): SessionExerciseAttributes | null {
  if (!attributes) {
    return null;
  }
  const normalizedExtras = normalizeExtras(attributes.extras);
  const candidate: SessionExerciseAttributes = {
    sets: attributes.sets ?? null,
    reps: attributes.reps ?? null,
    load: attributes.load ?? null,
    distance_m: attributes.distance_m ?? null,
    duration: attributes.duration ?? null,
    rpe: attributes.rpe ?? null,
    rest: attributes.rest ?? null,
    extras: normalizedExtras,
  };
  return isAttributesEmpty(candidate) ? null : candidate;
}

export async function listSessions(
  userId: string,
  q: SessionQuery,
): Promise<PaginatedResult<SessionListItem>> {
  const { status, plan_id, planned_from, planned_to, search, limit = 10, offset = 0 } = q;
  const query = executor()<Session>("sessions").where({ owner_id: userId }).whereNull("deleted_at");

  if (status) {
    query.andWhere({ status });
  }
  if (plan_id) {
    query.andWhere({ plan_id });
  }
  if (planned_from) {
    query.andWhere("planned_at", ">=", planned_from);
  }
  if (planned_to) {
    query.andWhere("planned_at", "<=", planned_to);
  }
  if (search) {
    query.andWhereILike("title", `%${search}%`);
  }

  const totalRow = await query.clone().count<{ count: string }[]>("* as count");
  const total = parseInt(totalRow[0].count, 10);

  const data = await query.clone().orderBy("planned_at", "desc").limit(limit).offset(offset);
  if (data.length === 0) {
    return { data: [], total, limit, offset };
  }

  // Count exercises in one query for the selected page, not one query per session.
  const counts = await executor()("session_exercises")
    .whereIn(
      "session_id",
      data.map((session) => session.id),
    )
    .select("session_id")
    .count<{ session_id: string; exercise_count: string }[]>("* as exercise_count")
    .groupBy("session_id");
  const countBySession = new Map(counts.map((row) => [row.session_id, Number(row.exercise_count)]));
  const summaries = data.map((session) => ({
    ...session,
    exercise_count: countBySession.get(session.id) ?? 0,
  }));

  return { data: summaries, total, limit, offset };
}

/**
 * The athlete a copied workout came from (US-3.6), while their account is active
 * and no block stands between them and the viewer.
 */
export async function findSourceCreator(
  sourceSessionId: string | null | undefined,
  viewerId: string,
): Promise<{ username: string; display_name: string } | null> {
  if (!sourceSessionId) {
    return null;
  }
  const query = db("sessions as s")
    .join("users as u", "u.id", "s.owner_id")
    .join("profiles as p", "p.user_id", "s.owner_id")
    .where("s.id", sourceSessionId)
    .select("p.alias as username", "u.display_name");
  whereActiveAccount(query, "u");
  whereNoBlockBetween(query, viewerId, "s.owner_id");
  const row = await query.first<{ username: string; display_name: string } | undefined>();
  return row ?? null;
}

export async function getSessionById(
  id: string,
  userId: string,
  options: SessionQueryOptions = {},
  trx?: Knex.Transaction,
): Promise<Session | undefined> {
  const query = executor(trx)<Session>("sessions").where({ id, owner_id: userId });
  if (!options.includeDeleted) {
    query.whereNull("deleted_at");
  }
  return query.first();
}

type SessionExerciseRow = {
  id: string;
  session_id: string;
  exercise_id: string | null;
  exercise_name: string | null; // Snapshot of exercise name
  distance_profile: DistanceProfile | null;
  measure: ExerciseMeasure | null;
  order_index: number;
  block_id: string | null;
  status: SessionExerciseStatus;
  source: SessionSetSource;
  notes: string | null;
  created_at?: Date | string | null;
  updated_at?: Date | string | null;
  planned_sets: number | null;
  planned_reps: number | null;
  planned_load: number | string | null;
  plan_distance_m: number | string | null;
  planned_duration: DatabaseInterval;
  planned_rpe: number | null;
  planned_rest: DatabaseInterval;
  planned_extras: unknown;
};

type SessionExerciseSetRow = {
  id: string;
  session_exercise_id: string;
  order_index: number;
  status: SessionSetStatus;
  source: SessionSetSource;
  planned_reps: number | null;
  planned_weight_kg: number | string | null;
  planned_distance_m: number | string | null;
  planned_duration_sec: number | null;
  planned_rpe: number | null;
  planned_rest_sec: number | null;
  reps: number | null;
  weight_kg: number | string | null;
  distance_m: number | string | null;
  duration_sec: number | null;
  rpe: number | null;
  rest_sec: number | null;
  heart_rate_bpm: number | null;
  work_sec: number | null;
  extras: unknown;
  recorded_at: Date | string | null;
  notes: string | null;
  created_at?: Date | string | null;
};

export async function getSessionWithDetails(
  id: string,
  userId: string,
  options: SessionQueryOptions = {},
  trx?: Knex.Transaction,
): Promise<SessionWithExercises | undefined> {
  const session = await getSessionById(id, userId, options, trx);
  if (!session) {
    return undefined;
  }

  const exec = executor(trx);
  const exerciseRows = await exec<SessionExerciseRow>("session_exercises as se")
    .leftJoin("planned_exercise_attributes as plan", "plan.session_exercise_id", "se.id")
    .leftJoin("exercises as ex", "ex.id", "se.exercise_id")
    .where("se.session_id", id)
    .orderBy("se.order_index", "asc")
    .select<SessionExerciseRow[]>([
      "se.id as id",
      "se.session_id as session_id",
      "se.exercise_id as exercise_id",
      "se.exercise_name as exercise_name",
      "ex.distance_profile as distance_profile",
      "ex.measure as measure",
      "se.order_index as order_index",
      "se.block_id as block_id",
      "se.status as status",
      "se.source as source",
      "se.notes as notes",
      "se.created_at as created_at",
      "se.updated_at as updated_at",
      "plan.sets as planned_sets",
      "plan.reps as planned_reps",
      "plan.load as planned_load",
      "plan.distance_m as plan_distance_m",
      "plan.duration as planned_duration",
      "plan.rpe as planned_rpe",
      "plan.rest as planned_rest",
      "plan.extras as planned_extras",
    ]);

  const exerciseIds = exerciseRows.map((row) => row.id);

  const setRows = exerciseIds.length
    ? await exec<SessionExerciseSetRow>("exercise_sets")
        .whereIn("session_exercise_id", exerciseIds)
        .orderBy([
          { column: "session_exercise_id", order: "asc" },
          { column: "order_index", order: "asc" },
        ])
        .select([
          "id",
          "session_exercise_id",
          "order_index",
          "status",
          "source",
          ...PLANNED_SET_COLUMNS,
          "reps",
          "weight_kg",
          "distance_m",
          "duration_sec",
          "rpe",
          "rest_sec",
          "heart_rate_bpm",
          "work_sec",
          "extras",
          "recorded_at",
          "notes",
          "created_at",
        ])
    : [];

  const setsByExercise = new Map<string, SessionExerciseSet[]>();
  for (const row of setRows) {
    const list = setsByExercise.get(row.session_exercise_id) ?? [];
    list.push({
      id: row.id,
      order_index: row.order_index,
      status: row.status,
      source: row.source,
      planned: toPlannedSetValues(row),
      reps: row.reps ?? null,
      weight_kg: toNumber(row.weight_kg),
      distance_m: toNumber(row.distance_m),
      duration_sec: row.duration_sec ?? null,
      rpe: row.rpe ?? null,
      rest_sec: row.rest_sec ?? null,
      heart_rate_bpm: row.heart_rate_bpm ?? null,
      work_sec: row.work_sec ?? null,
      extras: normalizeExtras(row.extras),
      recorded_at: toDateString(row.recorded_at) ?? null,
      notes: row.notes ?? null,
      created_at: toDateString(row.created_at),
    });
    setsByExercise.set(row.session_exercise_id, list);
  }

  const exercises: SessionExercise[] = exerciseRows.map((row) => {
    const planned: SessionExerciseAttributes | null = buildAttributes({
      sets: row.planned_sets ?? null,
      reps: row.planned_reps ?? null,
      load: toNumber(row.planned_load),
      distance_m: toNumber(row.plan_distance_m),
      duration: toSessionInterval(row.planned_duration),
      rpe: row.planned_rpe ?? null,
      rest: toSessionInterval(row.planned_rest),
      extras: normalizeExtras(row.planned_extras),
    });

    return {
      id: row.id,
      session_id: row.session_id,
      exercise_id: row.exercise_id,
      exercise_name: row.exercise_name ?? null,
      distance_profile: row.distance_profile ?? null,
      measure: row.measure ?? null,
      order_index: row.order_index,
      block_id: row.block_id ?? null,
      status: row.status,
      source: row.source,
      notes: row.notes ?? null,
      created_at: toDateString(row.created_at),
      updated_at: toDateString(row.updated_at),
      planned,
      actual: null,
      sets: setsByExercise.get(row.id) ?? [],
    };
  });

  return {
    ...session,
    exercises,
    blocks: exercises.some((exercise) => exercise.block_id) ? await findSessionBlocks(id, trx) : [],
    photo: await findSessionPhoto(id, trx),
    intake: await findSessionIntake(id, trx),
    saved_workout: await findSavedWorkout(id, trx),
  };
}

/** The active Library workout saved from a session (ADR-052), as the owner sees it. */
async function findSavedWorkout(
  sessionId: string,
  trx?: Knex.Transaction,
): Promise<{ id: string; name: string } | null> {
  const workout = await findActiveWorkoutBySource(sessionId, trx);
  return workout ? { id: workout.id, name: workout.name } : null;
}

export async function createSession(row: Session, trx?: Knex.Transaction): Promise<number> {
  return executor(trx)("sessions").insert(row);
}

export async function updateSession(
  id: string,
  userId: string,
  updates: Partial<Session>,
  trx?: Knex.Transaction,
) {
  return executor(trx)("sessions")
    .where({ id, owner_id: userId })
    .whereNull("deleted_at")
    .update({ ...updates, updated_at: new Date().toISOString() });
}

export async function cancelSession(
  id: string,
  userId: string,
  trx?: Knex.Transaction,
): Promise<number> {
  const timestamp = new Date().toISOString();
  return executor(trx)("sessions").where({ id, owner_id: userId }).whereNull("deleted_at").update({
    status: "canceled",
    deleted_at: timestamp,
    updated_at: timestamp,
  });
}

/**
 * Runs after a workout is saved. A failure is only logged: an error would tell the
 * client to try again and save the workout twice.
 */
export async function refreshSessionSummary(concurrent = true): Promise<void> {
  try {
    await db.raw("SELECT public.refresh_session_summary(?)", [concurrent]);
  } catch (err) {
    logger.error({ err }, "[sessions] Could not refresh the session summary");
  }
}

export interface ScheduledSessionWindow {
  id: string;
  planned_at: string;
  planned_duration_min: number;
}

/**
 * Sessions of a user whose planned interval overlaps any of the given windows.
 * This is the single definition of a schedule conflict (see `sessions.schedule.ts`):
 * half-open intervals `[planned_at, planned_at + planned_duration_min)` that
 * overlap. Canceled and deleted sessions occupy no time.
 */
export async function findOverlappingSessions(
  userId: string,
  windows: readonly ScheduleWindow[],
  options: { excludeSessionId?: string } = {},
  trx?: Knex.Transaction,
): Promise<ScheduledSessionWindow[]> {
  if (!windows.length) {
    return [];
  }

  const values = windows.map(() => "(?::timestamptz, ?::integer)").join(", ");
  const bindings = windows.flatMap((window) => [
    new Date(window.start).toISOString(),
    window.durationMin,
  ]);

  const query = executor(trx)("sessions")
    .select("id", "planned_at", "planned_duration_min")
    .where({ owner_id: userId })
    .whereNull("deleted_at")
    .whereNot("status", "canceled")
    .whereRaw(
      `EXISTS (SELECT 1 FROM (VALUES ${values}) AS w(start_at, duration_min)
        WHERE sessions.planned_at < w.start_at + w.duration_min * interval '1 minute'
          AND w.start_at < sessions.planned_at + sessions.planned_duration_min * interval '1 minute')`,
      bindings,
    )
    .orderBy("planned_at", "asc");

  if (options.excludeSessionId) {
    query.andWhere("id", "<>", options.excludeSessionId);
  }

  const rows = (await query) as Array<{
    id: string;
    planned_at: Date | string;
    planned_duration_min: number;
  }>;

  return rows.map(({ id, planned_at, planned_duration_min }) => ({
    id,
    planned_at:
      planned_at instanceof Date ? planned_at.toISOString() : new Date(planned_at).toISOString(),
    planned_duration_min,
  }));
}

export async function replaceSessionExercises(
  trx: Knex.Transaction,
  sessionId: string,
  { exercises, blocks }: SessionStructure,
): Promise<void> {
  // Keep the name snapshot an exercise already has in this session. Replacing
  // the rows must not rename recorded history after a catalogue rename (#289).
  const previousRows = ((await trx("session_exercises")
    .where({ session_id: sessionId })
    .select("exercise_id", "exercise_name", "created_at")) ?? []) as Array<{
    exercise_id: string | null;
    exercise_name: string | null;
    created_at: Date | string;
  }>;
  const exerciseNamesMap = new Map<string, string>();
  for (const row of previousRows) {
    if (row.exercise_id && row.exercise_name) {
      exerciseNamesMap.set(row.exercise_id, row.exercise_name);
    }
  }

  await trx("session_exercises").where({ session_id: sessionId }).del();
  await trx(SESSION_BLOCKS_TABLE).where({ session_id: sessionId }).del();

  if (!exercises.length) {
    return;
  }

  const timestamp = new Date().toISOString();
  // An edited structure keeps the date of the first one. A Library workout follows
  // such edits, but not work added while training after it was saved (ADR-052 §3).
  const structuredAt = previousRows
    .map((row) => new Date(row.created_at).toISOString())
    .reduce((earliest, date) => (date < earliest ? date : earliest), timestamp);

  if (blocks.length) {
    await trx(SESSION_BLOCKS_TABLE).insert(
      blocks.map((block) => ({
        ...block,
        session_id: sessionId,
        created_at: timestamp,
        updated_at: timestamp,
      })),
    );
  }

  // New exercises take a snapshot of the catalogue name at the time they are added.
  const exerciseIds = exercises
    .map((e) => e.exercise_id)
    .filter((id): id is string => id !== null && id !== undefined && !exerciseNamesMap.has(id));

  if (exerciseIds.length > 0) {
    const exerciseRows = (await trx("exercises")
      .whereIn("id", exerciseIds)
      .select("id", "name")) as Array<{ id: string; name: string }>;

    for (const row of exerciseRows) {
      exerciseNamesMap.set(row.id, row.name);
    }
  }

  await trx("session_exercises").insert(
    exercises.map((exercise) => ({
      id: exercise.id,
      session_id: sessionId,
      exercise_id: exercise.exercise_id,
      exercise_name: exercise.exercise_id
        ? (exerciseNamesMap.get(exercise.exercise_id) ?? null)
        : null,
      order_index: exercise.order_index,
      block_id: exercise.block_id,
      status: exercise.status,
      source: exercise.source,
      notes: exercise.notes,
      created_at: structuredAt,
      updated_at: timestamp,
    })),
  );

  const plannedRows = exercises
    .map((exercise) => {
      const planned = buildAttributes(exercise.planned);
      if (!planned) {
        return null;
      }
      return {
        session_exercise_id: exercise.id,
        sets: planned.sets,
        reps: planned.reps,
        load: planned.load,
        distance_m: planned.distance_m,
        duration: planned.duration,
        rpe: planned.rpe,
        rest: planned.rest,
        extras: planned.extras ?? {},
        created_at: timestamp,
      };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

  if (plannedRows.length) {
    await trx("planned_exercise_attributes").insert(plannedRows);
  }

  const setRows = exercises.flatMap((exercise) =>
    exercise.sets.map((set) => ({
      id: set.id,
      session_exercise_id: exercise.id,
      order_index: set.order_index,
      status: set.status,
      source: set.source,
      ...fromPlannedSetValues(set.planned),
      reps: set.reps ?? null,
      weight_kg: set.weight_kg ?? null,
      distance_m: set.distance_m ?? null,
      duration_sec: set.duration_sec ?? null,
      rpe: set.rpe ?? null,
      rest_sec: set.rest_sec ?? null,
      heart_rate_bpm: set.heart_rate_bpm ?? null,
      work_sec: set.work_sec ?? null,
      extras: set.extras ?? {},
      recorded_at: set.recorded_at ?? null,
      notes: set.notes ?? null,
      created_at: structuredAt,
    })),
  );

  if (setRows.length) {
    await trx("exercise_sets").insert(setRows);
  }
  await assertSetsFitMeasure(trx, sessionId);
}

export async function listSessionSets(sessionId: string, trx?: Knex.Transaction) {
  return executor(trx)("exercise_sets as s")
    .leftJoin("session_exercises as se", "se.id", "s.session_exercise_id")
    .leftJoin("exercises as e", "e.id", "se.exercise_id")
    .select(
      "s.id",
      "e.id as exercise_id",
      "e.name as exercise_name",
      "e.main_vibe",
      "s.order_index",
      "s.reps",
      "s.weight_kg",
      "s.distance_m",
      "s.duration_sec",
      "s.rpe",
      "s.rest_sec",
      "s.extras",
      "s.recorded_at",
      "s.notes",
    )
    .where("se.session_id", sessionId)
    .orderBy([
      { column: "se.order_index", order: "asc" },
      { column: "s.order_index", order: "asc" },
    ]);
}

/**
 * Returns completed strength work by body region for service-layer weighting.
 * Core and exercises without a body part are intentionally neutral. Full-body work is
 * kept separate so the consuming calculation can allocate it explicitly.
 */
export async function listRegionalStrengthStimuli(
  userId: string,
  window: RegionalTrainingLoadWindow,
  trx?: Knex.Transaction,
): Promise<RegionalStrengthStimulus[]> {
  const result = await executor(trx).raw<{
    rows: Array<{
      region: "upper" | "lower" | "fullBody";
      completed_at: string | Date;
      set_count: number | string;
      average_rpe: number | string | null;
    }>;
  }>(
    `
      SELECT
        CASE
          WHEN e.main_body_part IN ('chest', 'back', 'shoulders', 'arms')
            THEN 'upper'
          WHEN e.main_body_part = 'legs'
            THEN 'lower'
          WHEN e.main_body_part = 'full_body'
            THEN 'fullBody'
        END AS region,
        s.completed_at,
        GREATEST(COUNT(es.id) FILTER (WHERE es.status = 'completed'), 1) AS set_count,
        AVG(es.rpe) FILTER (WHERE es.status = 'completed' AND es.rpe BETWEEN 1 AND 10) AS average_rpe
      FROM sessions s
      INNER JOIN session_exercises se ON se.session_id = s.id
      INNER JOIN exercises e ON e.id = se.exercise_id
      LEFT JOIN exercise_sets es ON es.session_exercise_id = se.id
      WHERE s.owner_id = ?
        AND s.status = 'completed'
        AND s.completed_at IS NOT NULL
        AND s.deleted_at IS NULL
        AND s.completed_at BETWEEN ? AND ?
        AND e.main_vibe = 'strength'
        AND e.main_body_part IN (
          'chest', 'back', 'shoulders', 'arms', 'legs', 'full_body'
        )
      GROUP BY se.id, e.main_body_part, s.completed_at
    `,
    [userId, window.from, window.to],
  );

  return (result.rows ?? []).map((row) => ({
    region: row.region,
    completedAt:
      row.completed_at instanceof Date ? row.completed_at.toISOString() : row.completed_at,
    setCount: Number(row.set_count),
    averageRpe: row.average_rpe === null ? null : Number(row.average_rpe),
  }));
}

export async function listCompletedSessionIdsForGamification(
  userId: string,
  trx?: Knex.Transaction,
): Promise<string[]> {
  const rows = await executor(trx)("sessions")
    .where({ owner_id: userId, status: "completed" })
    .whereNull("deleted_at")
    .whereNotNull("completed_at")
    .orderBy("completed_at", "asc")
    .orderBy("id", "asc")
    .select<Array<{ id: string }>>("id");
  return rows.map((row) => row.id);
}

/**
 * Completed workouts not yet scored (`points` is null), oldest first. Another
 * workout's reconciliation can run between a workout's save and its own job, so
 * the incremental path scores these too before it marks the projection fresh.
 */
export async function listCompletedSessionIdsAwaitingGamification(
  userId: string,
  trx?: Knex.Transaction,
): Promise<string[]> {
  const rows = await executor(trx)("sessions")
    .where({ owner_id: userId, status: "completed" })
    .whereNull("deleted_at")
    .whereNotNull("completed_at")
    .whereNull("points")
    .orderBy("completed_at", "asc")
    .orderBy("id", "asc")
    .select<Array<{ id: string }>>("id");
  return rows.map((row) => row.id);
}

export async function clearCompletedSessionGamificationRebuildFlags(
  userId: string,
  trx?: Knex.Transaction,
): Promise<void> {
  await executor(trx)("sessions")
    .where({ owner_id: userId, status: "completed" })
    .whereNull("deleted_at")
    .update({
      gamification_rebuild_required: false,
      updated_at: new Date().toISOString(),
    });
}
