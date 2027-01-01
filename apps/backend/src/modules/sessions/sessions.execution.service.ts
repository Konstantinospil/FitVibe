import { v4 as uuidv4 } from "uuid";
import type { Knex } from "knex";
import { db } from "../../db/connection.js";
import { HttpError } from "../../utils/http.js";
import { insertAudit } from "../common/audit.util.js";
import { getSessionWithDetails } from "./sessions.repository.js";
import {
  EMPTY_SET_METRICS,
  hasMetricValue,
  normalizeSetMetrics,
  trimToNull,
  normalizeHeartRate,
} from "./sessions.normalization.js";
import { assertSetsFitMeasure } from "./sessions.measure.js";
import type { Session, SessionSetPlannedValues, SessionWithExercises } from "./sessions.types.js";

/**
 * Live workout execution (ADR-043, #365). Every command works on a session the
 * athlete owns that is in progress, runs in one transaction with the session row
 * locked, and returns the whole session so the client never derives the
 * authoritative order or state on its own. Commands are idempotent where a retry
 * could otherwise repeat work: recording or skipping the same set twice leaves
 * one result; pausing or resuming twice changes nothing.
 */

export interface RecordSetCommand {
  status: "completed" | "skipped";
  reps?: number | null;
  weight_kg?: number | null;
  distance_m?: number | null;
  duration_sec?: number | null;
  rpe?: number | null;
  rest_sec?: number | null;
  heart_rate_bpm?: number | null;
  notes?: string | null;
  /** The round's work time ran out: record it as of that moment, not of this request. */
  at_work_end?: boolean;
}

export interface AddSetCommand {
  planned?: SessionSetPlannedValues | null;
}

/** `now`: before the exercise that is due, which follows afterwards. */
export const ADDED_EXERCISE_POSITIONS = ["now", "end"] as const;

export interface AddExerciseCommand {
  exercise_id: string;
  position: (typeof ADDED_EXERCISE_POSITIONS)[number];
}

type ActiveSession = Pick<
  Session,
  "id" | "owner_id" | "status" | "paused_at" | "paused_seconds" | "set_started_at"
>;

const MS_PER_SECOND = 1000;

const secondsBetween = (from: string | Date, to: Date) =>
  Math.max(0, Math.round((to.getTime() - new Date(from).getTime()) / MS_PER_SECOND));

/**
 * Seconds of an open pause folded into the total, for a session that resumes or
 * finishes while paused.
 */
export function closedPause(session: Pick<Session, "paused_at" | "paused_seconds">, now: Date) {
  return {
    paused_at: null,
    paused_seconds:
      (session.paused_seconds ?? 0) +
      (session.paused_at ? secondsBetween(session.paused_at, now) : 0),
  };
}

async function lockActiveSession(
  trx: Knex.Transaction,
  userId: string,
  sessionId: string,
): Promise<ActiveSession> {
  const session = (await trx("sessions")
    .where({ id: sessionId, owner_id: userId })
    .whereNull("deleted_at")
    .forUpdate()
    .first("id", "owner_id", "status", "paused_at", "paused_seconds", "set_started_at")) as
    ActiveSession | undefined;
  if (!session) {
    throw new HttpError(404, "E.SESSION.NOT_FOUND", "SESSION_NOT_FOUND");
  }
  if (session.status !== "in_progress") {
    throw new HttpError(
      409,
      "E.SESSION.NOT_ACTIVE",
      "Only a workout in progress can be changed while training",
    );
  }
  return session;
}

async function exerciseOfSession(trx: Knex.Transaction, sessionId: string, exerciseRowId: string) {
  const exercise = (await trx("session_exercises")
    .where({ id: exerciseRowId, session_id: sessionId })
    .first("id", "status")) as { id: string; status: string } | undefined;
  if (!exercise) {
    throw new HttpError(404, "E.SESSION.EXERCISE_NOT_FOUND", "Exercise not found in this workout");
  }
  return exercise;
}

/**
 * The set to do now: the first planned one of the exercises that aren't skipped.
 * A block's members take turns, round by round (ADR-069); `openPositions` in the
 * frontend's `lib/execution/liveWorkout.ts` follows the same order.
 */
async function currentSetId(trx: Knex.Transaction, sessionId: string): Promise<string | null> {
  const blockStarts = trx("session_exercises")
    .where({ session_id: sessionId })
    .groupBy("block_id")
    .select("block_id")
    .min("order_index as starts_at")
    .as("b");
  const set = (await trx("exercise_sets as s")
    .join("session_exercises as se", "se.id", "s.session_exercise_id")
    .leftJoin(blockStarts, "b.block_id", "se.block_id")
    .where({ "se.session_id": sessionId, "s.status": "planned" })
    .whereNot("se.status", "skipped")
    .orderByRaw("COALESCE(b.starts_at, se.order_index), s.order_index, se.order_index")
    .first("s.id")) as { id: string } | undefined;
  return set?.id ?? null;
}

/** The block's rest between rounds, when `nextSetId` opens a later round of the same block. */
async function roundRestBetween(
  trx: Knex.Transaction,
  setId: string,
  nextSetId: string | null,
): Promise<number | null> {
  if (!nextSetId) {
    return null;
  }
  const block = (await trx("exercise_sets as s")
    .join("session_exercises as se", "se.id", "s.session_exercise_id")
    .join("session_blocks as b", "b.id", "se.block_id")
    .join("session_exercises as next_se", "next_se.block_id", "b.id")
    .join("exercise_sets as next_s", "next_s.session_exercise_id", "next_se.id")
    .where({ "s.id": setId, "next_s.id": nextSetId })
    .whereRaw("next_s.order_index > s.order_index")
    .first("b.round_rest_sec")) as { round_rest_sec: number | null } | undefined;
  return block?.round_rest_sec ?? null;
}

/**
 * Runs a command that may change which set is due, and then starts the timer of
 * the new one: after the rest that `work` reports, counted from `at`, or at once. A
 * rest still running is kept. A command that leaves the same set due leaves its timer alone.
 */
async function withSetTimer<T>(
  trx: Knex.Transaction,
  session: ActiveSession,
  work: (dueSetId: string | null) => Promise<{ details: T; restSec?: number; at?: Date }>,
): Promise<T> {
  const before = await currentSetId(trx, session.id);
  const { details, restSec, at } = await work(before);
  if ((await currentSetId(trx, session.id)) !== before) {
    const now = Date.now();
    const runningRest = session.set_started_at ? new Date(session.set_started_at).getTime() : now;
    const start =
      restSec === undefined
        ? Math.max(now, runningRest)
        : (at?.getTime() ?? now) + restSec * MS_PER_SECOND;
    await trx("sessions")
      .where({ id: session.id })
      .update({ set_started_at: new Date(start).toISOString() });
  }
  return details;
}

/** Seconds worked on the current set so far: not its rest, and nothing of a pause. */
function workedSeconds(session: ActiveSession, now: Date): number | null {
  return session.set_started_at
    ? secondsBetween(session.set_started_at, session.paused_at ? new Date(session.paused_at) : now)
    : null;
}

/**
 * When the running round's work time ran out (ADR-069): in the past if the page was in
 * the background, and never later than now. Null for a round without a work time.
 */
function workEnd(session: ActiveSession, workSec: number | null, now: Date): Date | null {
  if (workSec === null || !session.set_started_at || session.paused_at) {
    return null;
  }
  const end = new Date(session.set_started_at).getTime() + workSec * MS_PER_SECOND;
  return new Date(Math.min(end, now.getTime()));
}

/**
 * The place in the workout's order for an exercise done now: that of the exercise
 * due, or of the first one of its block, whose members stay together (ADR-046).
 * Everything from there on moves one place back. Null when nothing is due.
 */
async function makeRoomBeforeCurrent(
  trx: Knex.Transaction,
  sessionId: string,
): Promise<number | null> {
  const dueSetId = await currentSetId(trx, sessionId);
  if (!dueSetId) {
    return null;
  }
  const due = (await trx("session_exercises as se")
    .join("exercise_sets as s", "s.session_exercise_id", "se.id")
    .where("s.id", dueSetId)
    .first("se.order_index", "se.block_id")) as { order_index: number; block_id: string | null };
  const first = due.block_id
    ? ((await trx("session_exercises")
        .where({ session_id: sessionId, block_id: due.block_id })
        .min<{ min: number }>("order_index as min")
        .first()) ?? { min: due.order_index })
    : { min: due.order_index };
  const following = (await trx("session_exercises")
    .where({ session_id: sessionId })
    .andWhere("order_index", ">=", first.min)
    .orderBy("order_index", "desc")
    .select("id", "order_index")) as Array<{ id: string; order_index: number }>;
  // From the back: an order is unique within a session at every step.
  for (const { id, order_index } of following) {
    await trx("session_exercises")
      .where({ id })
      .update({ order_index: order_index + 1 });
  }
  return first.min;
}

/** When the current set started, moved by a pause that ends now; a rest goes on meanwhile. */
function setStartAfterPause(session: ActiveSession, now: Date): string | null {
  if (!session.paused_at || !session.set_started_at) {
    return null;
  }
  const start = new Date(session.set_started_at).getTime();
  const trainedMs = Math.max(0, new Date(session.paused_at).getTime() - start);
  return new Date(Math.max(start, now.getTime()) - trainedMs).toISOString();
}

async function run(
  userId: string,
  sessionId: string,
  action: string,
  command: (trx: Knex.Transaction, session: ActiveSession) => Promise<Record<string, unknown>>,
): Promise<SessionWithExercises> {
  const { metadata, updated } = await db.transaction(async (trx) => {
    const session = await lockActiveSession(trx, userId, sessionId);
    const details = await command(trx, session);
    await assertSetsFitMeasure(trx, sessionId);
    await trx("sessions").where({ id: sessionId }).update({ updated_at: new Date().toISOString() });
    const saved = await getSessionWithDetails(sessionId, userId, {}, trx);
    if (!saved) {
      throw new HttpError(500, "E.SESSION.UPDATE_FAILED", "SESSION_UPDATE_FAILED");
    }
    return { metadata: details, updated: saved };
  });
  await insertAudit({
    actorUserId: userId,
    entityType: "sessions",
    action,
    entityId: sessionId,
    metadata,
  });
  return updated;
}

export function pauseSession(userId: string, sessionId: string) {
  return run(userId, sessionId, "pause", async (trx, session) => {
    if (!session.paused_at) {
      await trx("sessions")
        .where({ id: session.id })
        .update({ paused_at: new Date().toISOString() });
    }
    return {};
  });
}

export function resumeSession(userId: string, sessionId: string) {
  return run(userId, sessionId, "resume", async (trx, session) => {
    if (session.paused_at) {
      const now = new Date();
      await trx("sessions")
        .where({ id: session.id })
        .update({
          ...closedPause(session, now),
          set_started_at: setStartAfterPause(session, now),
        });
    }
    return {};
  });
}

/** Start the current set's timer again, also to cut its rest short. Nothing recorded changes. */
export function restartSetTimer(userId: string, sessionId: string) {
  return run(userId, sessionId, "restart_set_timer", async (trx, session) => {
    await trx("sessions")
      .where({ id: session.id })
      .update({ set_started_at: new Date().toISOString() });
    return {};
  });
}

/** Record what was done in a set, correct it, or skip it. */
export function recordSet(
  userId: string,
  sessionId: string,
  setId: string,
  command: RecordSetCommand,
) {
  return run(userId, sessionId, "record_set", async (trx, session) => {
    const set = (await trx("exercise_sets as s")
      .join("session_exercises as se", "se.id", "s.session_exercise_id")
      .leftJoin("session_blocks as b", "b.id", "se.block_id")
      .where({ "s.id": setId, "se.session_id": sessionId })
      .first("s.id", "s.recorded_at", "s.planned_rest_sec", "b.work_sec as round_work_sec")) as
      | {
          id: string;
          recorded_at: Date | string | null;
          planned_rest_sec: number | null;
          round_work_sec: number | null;
        }
      | undefined;
    if (!set) {
      throw new HttpError(404, "E.SESSION.SET_NOT_FOUND", "Set not found in this workout");
    }

    const performed = normalizeSetMetrics(command, "set");
    const heartRate = normalizeHeartRate(command.heart_rate_bpm, "set");
    if (command.status === "skipped" && (hasMetricValue(performed) || heartRate !== null)) {
      throw new HttpError(
        422,
        "E.SESSION.INVALID_SET",
        "set: a skipped set cannot have performed values",
      );
    }
    const completed = command.status === "completed";
    return withSetTimer(trx, session, async (dueSetId) => {
      const received = new Date();
      const now =
        (command.at_work_end && setId === dueSetId
          ? workEnd(session, set.round_work_sec, received)
          : null) ?? received;
      // Only the set that was due has been timed; a correction keeps its time.
      const timed = setId === dueSetId ? { work_sec: workedSeconds(session, now) } : {};
      await trx("exercise_sets")
        .where({ id: setId })
        .update({
          status: command.status,
          ...(completed ? performed : EMPTY_SET_METRICS),
          heart_rate_bpm: completed ? heartRate : null,
          // A correction keeps the time the set was first recorded.
          recorded_at: completed ? (set.recorded_at ?? now.toISOString()) : null,
          ...(completed ? timed : { work_sec: null }),
          ...(command.notes !== undefined ? { notes: trimToNull(command.notes) } : {}),
        });
      const rest = async () =>
        performed.rest_sec ??
        (await roundRestBetween(trx, setId, await currentSetId(trx, sessionId))) ??
        set.planned_rest_sec ??
        0;
      return {
        details: { set_id: setId, status: command.status, changes: command },
        restSec: completed ? await rest() : undefined,
        at: now,
      };
    });
  });
}

/** Add a set to an exercise while training; it starts as planned work. */
export function addSet(
  userId: string,
  sessionId: string,
  exerciseRowId: string,
  command: AddSetCommand,
) {
  return run(userId, sessionId, "add_set", (trx, session) =>
    withSetTimer(trx, session, async () => {
      await exerciseOfSession(trx, sessionId, exerciseRowId);
      const last = (await trx("exercise_sets")
        .where({ session_exercise_id: exerciseRowId })
        .max<{ max: number | null }>("order_index as max")
        .first()) ?? { max: null };
      const planned = normalizeSetMetrics(command.planned, "set planned");
      const id = uuidv4();
      await trx("exercise_sets").insert({
        id,
        session_exercise_id: exerciseRowId,
        order_index: (last.max ?? 0) + 1,
        status: "planned",
        source: "added",
        planned_reps: planned.reps,
        planned_weight_kg: planned.weight_kg,
        planned_distance_m: planned.distance_m,
        planned_duration_sec: planned.duration_sec,
        planned_rpe: planned.rpe,
        planned_rest_sec: planned.rest_sec,
        created_at: new Date().toISOString(),
      });
      // Adding a set to a skipped exercise brings the exercise back.
      await trx("session_exercises")
        .where({ id: exerciseRowId })
        .update({ status: "planned", updated_at: new Date().toISOString() });
      return { details: { exercise_row_id: exerciseRowId, set_id: id } };
    }),
  );
}

/** An exercise the athlete may add to a workout: their own, a global or a public one. */
export async function findAddableExercise(
  trx: Knex.Transaction,
  userId: string,
  exerciseId: string,
): Promise<{ id: string; name: string }> {
  const exercise = (await trx("exercises")
    .where({ id: exerciseId })
    .whereNull("archived_at")
    .andWhere((query) => {
      void query.where({ owner_id: userId }).orWhereNull("owner_id").orWhere({ is_public: true });
    })
    .first("id", "name")) as { id: string; name: string } | undefined;
  if (!exercise) {
    throw new HttpError(404, "E.EXERCISE.NOT_FOUND", "Exercise not found");
  }
  return exercise;
}

/** Add an exercise now or at the end of the workout, with one empty set to record. */
export function addExercise(userId: string, sessionId: string, command: AddExerciseCommand) {
  return run(userId, sessionId, "add_exercise", (trx, session) =>
    withSetTimer(trx, session, async () => {
      const exercise = await findAddableExercise(trx, userId, command.exercise_id);
      const place = command.position === "now" ? await makeRoomBeforeCurrent(trx, sessionId) : null;
      const last = (await trx("session_exercises")
        .where({ session_id: sessionId })
        .max<{ max: number | null }>("order_index as max")
        .first()) ?? { max: null };
      const id = uuidv4();
      const now = new Date().toISOString();
      await trx("session_exercises").insert({
        id,
        session_id: sessionId,
        exercise_id: exercise.id,
        exercise_name: exercise.name,
        order_index: place ?? (last.max ?? 0) + 1,
        status: "planned",
        source: "added",
        created_at: now,
        updated_at: now,
      });
      await trx("exercise_sets").insert({
        id: uuidv4(),
        session_exercise_id: id,
        order_index: 1,
        status: "planned",
        source: "added",
        created_at: now,
      });
      return { details: { exercise_row_id: id, exercise_id: exercise.id } };
    }),
  );
}

/** Skip an exercise: its remaining planned sets are skipped, recorded sets stay. */
export function skipExercise(userId: string, sessionId: string, exerciseRowId: string) {
  return run(userId, sessionId, "skip_exercise", (trx, session) =>
    withSetTimer(trx, session, async () => {
      await exerciseOfSession(trx, sessionId, exerciseRowId);
      await trx("session_exercises")
        .where({ id: exerciseRowId })
        .update({ status: "skipped", updated_at: new Date().toISOString() });
      await trx("exercise_sets")
        .where({ session_exercise_id: exerciseRowId, status: "planned" })
        .update({ status: "skipped" });
      return { details: { exercise_row_id: exerciseRowId } };
    }),
  );
}
