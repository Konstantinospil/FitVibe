import type {
  CorrectedSetValues,
  CorrectSessionRequest,
  SessionExercise,
  SessionExerciseSet,
  SessionWithExercises,
} from "../../services/sessionApi";
import { TRAINING_TIME_UNITS } from "../../config/trainingSurfaces";
import {
  isBlankSet,
  SET_METRIC_FIELDS,
  toMetricInputs,
  toMetricValues,
  type SetMetricInputs,
} from "../forms/setMetrics";
import { localDateKey, localTimeKey } from "../scheduling/sessionSchedule";
import type { LoadUnit } from "../units/load";
import type { WorkoutTimeInputs } from "./workoutTime";

/**
 * What an athlete changes in a completed workout (ADR-073). The server gets only the
 * differences, so everything untouched stays exactly as it was recorded.
 */

export interface SetDraft {
  key: string;
  /** Null for a set added in this correction. */
  stored: SessionExerciseSet | null;
  done: boolean;
  /** Planned work stays and can only be marked as not done. */
  removable: boolean;
  inputs: SetMetricInputs;
}

export interface ExerciseDraft {
  key: string;
  /** The exercise's row in the workout; null for one added in this correction. */
  rowId: string | null;
  exerciseId: string | null;
  name: string;
  removable: boolean;
  /** An exercise of a block has one set per round, so none can be added (ADR-046). */
  inBlock: boolean;
  sets: SetDraft[];
}

const hasTarget = (planned: object | null | undefined) =>
  Object.values(planned ?? {}).some(
    (value) => value !== null && (typeof value !== "object" || Object.keys(value as object).length),
  );

const isPlannedWork = ({ source, planned }: SessionExerciseSet | SessionExercise) =>
  source !== "added" && hasTarget(planned);

export function correctionDraft(
  session: SessionWithExercises,
  unit: LoadUnit,
  fallbackName: string,
): ExerciseDraft[] {
  return session.exercises.map((exercise) => {
    const inBlock = Boolean(exercise.block_id);
    return {
      key: exercise.id,
      rowId: exercise.id,
      exerciseId: exercise.exercise_id ?? null,
      name: exercise.exercise_name || fallbackName,
      removable: !inBlock && !isPlannedWork(exercise) && !exercise.sets.some(isPlannedWork),
      inBlock,
      sets: exercise.sets.map((set) => ({
        key: set.id,
        stored: set,
        done: set.status === "completed",
        removable: !inBlock && !isPlannedWork(set),
        inputs: toMetricInputs(set.status === "completed" ? set : null, unit),
      })),
    };
  });
}

/** Start and length without pauses, or the plan's when the workout was never timed. */
export function correctionTime(session: SessionWithExercises): WorkoutTimeInputs {
  const start = session.started_at ?? session.planned_at;
  const pausedMs = (session.paused_seconds ?? 0) * TRAINING_TIME_UNITS.millisecondsPerSecond;
  const minutes =
    session.started_at && session.completed_at
      ? Math.round(
          (new Date(session.completed_at).getTime() -
            new Date(session.started_at).getTime() -
            pausedMs) /
            TRAINING_TIME_UNITS.millisecondsPerMinute,
        )
      : session.planned_duration_min;
  return { day: localDateKey(start), time: localTimeKey(start), length: String(minutes) };
}

function valuesOf({ inputs, stored }: SetDraft, unit: LoadUnit): CorrectedSetValues {
  const values = toMetricValues(inputs, unit);
  // An untouched load stays exact: showing it in pounds rounds it.
  return stored && inputs.weight_kg === toMetricInputs(stored, unit).weight_kg
    ? { ...values, weight_kg: stored.weight_kg ?? null }
    : values;
}

function isChanged(set: SetDraft, stored: SessionExerciseSet, unit: LoadUnit) {
  const wasDone = stored.status === "completed";
  if (set.done !== wasDone) {
    return true;
  }
  const before = toMetricInputs(stored, unit);
  return set.done && SET_METRIC_FIELDS.some(({ metric }) => set.inputs[metric] !== before[metric]);
}

/** The request for everything that differs from the stored workout; empty if nothing does. */
export function correctionRequest(
  session: SessionWithExercises,
  exercises: ExerciseDraft[],
  unit: LoadUnit,
): CorrectSessionRequest {
  const request: Required<Omit<CorrectSessionRequest, "performed">> = {
    sets: [],
    added_sets: [],
    added_exercises: [],
    removed_set_ids: [],
    removed_exercise_row_ids: [],
  };
  const kept = new Map(exercises.map((exercise) => [exercise.rowId, exercise]));
  for (const stored of session.exercises) {
    const exercise = kept.get(stored.id);
    if (!exercise) {
      request.removed_exercise_row_ids.push(stored.id);
      continue;
    }
    const keptSets = new Set(exercise.sets.map((set) => set.stored?.id));
    request.removed_set_ids.push(
      ...stored.sets.filter((set) => !keptSets.has(set.id)).map((set) => set.id),
    );
  }
  for (const exercise of exercises) {
    // As in the manual Log, a new row left blank is no set (ADR-042).
    const added = exercise.sets
      .filter((set) => !set.stored && !isBlankSet(set.inputs))
      .map((set) => valuesOf(set, unit));
    if (exercise.rowId) {
      const rowId = exercise.rowId;
      request.added_sets.push(...added.map((set) => ({ exercise_row_id: rowId, ...set })));
    } else if (exercise.exerciseId) {
      request.added_exercises.push({ exercise_id: exercise.exerciseId, sets: added });
    }
    for (const set of exercise.sets) {
      if (set.stored && isChanged(set, set.stored, unit)) {
        request.sets.push({
          id: set.stored.id,
          ...(set.done
            ? { status: "completed" as const, ...valuesOf(set, unit) }
            : { status: "skipped" as const }),
        });
      }
    }
  }
  return Object.fromEntries(Object.entries(request).filter(([, part]) => part.length > 0));
}
