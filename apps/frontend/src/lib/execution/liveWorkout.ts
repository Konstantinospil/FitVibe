import { TRAINING_TIME_UNITS } from "../../config/trainingSurfaces";
import type {
  SessionBlock,
  SessionExercise,
  SessionExerciseSet,
  SessionWithExercises,
} from "../../services/sessionApi";
import { setFieldsFor, type SetMetricField } from "../forms/setMetrics";

/**
 * Pure rules for the live workout screen (ADR-043). The server owns order and
 * state; these helpers only read the session it returned.
 */

export interface LivePosition {
  exercise: SessionExercise;
  set: SessionExerciseSet;
  /** 1-based position of the set within its exercise. */
  setNumber: number;
  setCount: number;
  /** The block the exercise belongs to; each of its sets is a round. */
  block?: SessionBlock;
}

const isOpen = (set: SessionExerciseSet) => set.status === "planned";

/**
 * Every set still to do, in the server's order; skipped exercises are left out. A
 * block's exercises take turns, round by round, as in the server's `currentSetId`.
 */
export function openPositions(session: SessionWithExercises): LivePosition[] {
  const blocks = new Map((session.blocks ?? []).map((block) => [block.id, block]));
  const startOf = ({ block_id, order_index }: SessionExercise) =>
    session.exercises.find((other) => block_id && other.block_id === block_id)?.order_index ??
    order_index;
  return session.exercises
    .filter((exercise) => exercise.status !== "skipped")
    .flatMap((exercise) =>
      exercise.sets.flatMap((set, index) =>
        isOpen(set)
          ? [
              {
                exercise,
                set,
                setNumber: index + 1,
                setCount: exercise.sets.length,
                block: exercise.block_id ? blocks.get(exercise.block_id) : undefined,
              },
            ]
          : [],
      ),
    )
    .sort(
      (a, b) =>
        startOf(a.exercise) - startOf(b.exercise) ||
        a.set.order_index - b.set.order_index ||
        a.exercise.order_index - b.exercise.order_index,
    );
}

/** The set to record now, or null when nothing is left. */
export function currentPosition(session: SessionWithExercises): LivePosition | null {
  return openPositions(session)[0] ?? null;
}

/** The set after the current one, to prepare for. */
export function nextPosition(session: SessionWithExercises): LivePosition | null {
  return openPositions(session)[1] ?? null;
}

/** Any set of the workout by id, such as a recorded one to correct. */
export function positionOf(session: SessionWithExercises, setId: string): LivePosition | null {
  for (const exercise of session.exercises) {
    const index = exercise.sets.findIndex((set) => set.id === setId);
    if (index >= 0) {
      const set = exercise.sets[index];
      return {
        exercise,
        set,
        setNumber: index + 1,
        setCount: exercise.sets.length,
        block: session.blocks?.find(({ id }) => id === exercise.block_id),
      };
    }
  }
  return null;
}

/**
 * What to record for a set without a target: what the exercise measures, and the load
 * only with repetitions. An exercise that no longer exists counts repetitions.
 */
function usualFields(exercise: SessionExercise, timed: boolean) {
  const measure = exercise.measure ?? "repetition";
  return setFieldsFor(measure, timed).filter(
    ({ metric, resultOnly }) =>
      !resultOnly && metric !== "rpe" && (metric !== "weight_kg" || measure === "repetition"),
  );
}

/**
 * Fields to record for a set: those it has a target or a result for (or what its
 * exercise measures), then the optional results every set offers, such as heart rate.
 */
export function fieldsFor({
  set,
  exercise,
  block,
}: Pick<LivePosition, "set" | "exercise" | "block">): readonly SetMetricField[] {
  const timed = block?.kind === "interval";
  const suited = setFieldsFor(exercise.measure, timed);
  const targeted = suited.filter(
    ({ metric, resultOnly }) =>
      !resultOnly &&
      metric !== "heart_rate_bpm" &&
      (set.planned?.[metric] ?? set[metric] ?? null) !== null,
  );
  const resultOnly = suited.filter((field) => field.resultOnly);
  return [...(targeted.length > 0 ? targeted : usualFields(exercise, timed)), ...resultOnly];
}

const MS_PER_SECOND = TRAINING_TIME_UNITS.millisecondsPerSecond;

const secondsSince = (value: string, now: number) =>
  Math.max(0, Math.floor((now - new Date(value).getTime()) / MS_PER_SECOND));

/** Wall-clock time since the start, in seconds. */
export function elapsedSeconds(session: SessionWithExercises, now: number): number {
  if (!session.started_at) {
    return 0;
  }
  const end = session.completed_at ? new Date(session.completed_at).getTime() : now;
  return secondsSince(session.started_at, end);
}

/** Elapsed time without pauses, derived from the server's timestamps. */
export function activeSeconds(session: SessionWithExercises, now: number): number {
  const openPause = session.paused_at ? secondsSince(session.paused_at, now) : 0;
  return Math.max(0, elapsedSeconds(session, now) - (session.paused_seconds ?? 0) - openPause);
}

/**
 * Seconds of rest left before the current set starts, or 0. Rounded down: `now`
 * is up to a second old, so rounding up could show more than the whole rest.
 */
export function restRemaining(session: SessionWithExercises, now: number): number {
  return session.set_started_at
    ? Math.max(0, Math.floor((new Date(session.set_started_at).getTime() - now) / MS_PER_SECOND))
    : 0;
}

/** Time spent on the current set, without pauses; 0 while its rest runs. */
export function setSeconds(session: SessionWithExercises, now: number): number {
  const end = session.paused_at ? new Date(session.paused_at).getTime() : now;
  return session.set_started_at ? secondsSince(session.set_started_at, end) : 0;
}

/** When the running round's work time runs out, in milliseconds; null if it has none. */
export function workEndsAt(session: SessionWithExercises, workSec: number | null): number | null {
  return workSec === null || !session.set_started_at
    ? null
    : new Date(session.set_started_at).getTime() + workSec * MS_PER_SECOND;
}

/**
 * Time worked on the exercise the due set belongs to: its recorded sets and the
 * current one, without rest and pauses.
 */
export function exerciseSeconds(session: SessionWithExercises, now: number): number {
  const recorded = currentPosition(session)?.exercise.sets ?? [];
  return recorded.reduce((total, set) => total + (set.work_sec ?? 0), setSeconds(session, now));
}

/** `m:ss`, or `h:mm:ss` from one hour. */
export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export interface WorkoutSummary {
  completedSets: number;
  skippedSets: number;
  remainingSets: number;
  addedSets: number;
  /** Every set of the workout, whatever became of it. */
  totalSets: number;
  /** Exercises with nothing left to do and at least one set done. */
  completedExercises: number;
  totalExercises: number;
  addedExercises: number;
}

export function summarize(session: SessionWithExercises): WorkoutSummary {
  const sets = session.exercises.flatMap((exercise) => exercise.sets);
  return {
    completedSets: sets.filter((set) => set.status === "completed").length,
    skippedSets: sets.filter((set) => set.status === "skipped").length,
    remainingSets: openPositions(session).length,
    addedSets: sets.filter((set) => set.source === "added").length,
    totalSets: sets.length,
    completedExercises: session.exercises.filter(
      ({ status, sets: own }) =>
        status !== "skipped" && !own.some(isOpen) && own.some((set) => set.status === "completed"),
    ).length,
    totalExercises: session.exercises.length,
    addedExercises: session.exercises.filter(({ source }) => source === "added").length,
  };
}
