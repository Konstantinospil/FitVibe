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
  toEditedValues,
  toMetricInputs,
  type SetMetricInputs,
} from "../forms/setMetrics";
import { localDateKey, localTimeKey } from "../scheduling/sessionSchedule";
import type { DistanceUnit } from "../units/distance";
import type { DistanceExercise } from "../units/exerciseDistanceUnit";
import type { LoadUnit } from "../units/load";
import type { SetUnits } from "../units/useSetUnits";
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
  distanceProfile: DistanceExercise["profile"];
  measure: SessionExercise["measure"];
  /** Every set of the exercise has its distance in this unit. */
  distanceUnit: DistanceUnit;
  removable: boolean;
  /** An exercise of a block has one set per round, so none can be added (ADR-046). */
  inBlock: boolean;
  /** Its sets are rounds of an interval, which have a time (ADR-046). */
  timed: boolean;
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
  unitsFor: (exercise: DistanceExercise) => SetUnits,
  fallbackName: string,
): ExerciseDraft[] {
  return session.exercises.map((exercise) => {
    const inBlock = Boolean(exercise.block_id);
    const units = unitsFor({ id: exercise.exercise_id, profile: exercise.distance_profile });
    return {
      key: exercise.id,
      rowId: exercise.id,
      exerciseId: exercise.exercise_id ?? null,
      name: exercise.exercise_name || fallbackName,
      distanceProfile: exercise.distance_profile,
      measure: exercise.measure,
      distanceUnit: units.distance,
      removable: !inBlock && !isPlannedWork(exercise) && !exercise.sets.some(isPlannedWork),
      inBlock,
      timed: session.blocks?.find(({ id }) => id === exercise.block_id)?.kind === "interval",
      sets: exercise.sets.map((set) => ({
        key: set.id,
        stored: set,
        done: set.status === "completed",
        removable: !inBlock && !isPlannedWork(set),
        inputs: toMetricInputs(set.status === "completed" ? set : null, units),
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

const valuesOf = ({ inputs, stored }: SetDraft, units: SetUnits): CorrectedSetValues =>
  toEditedValues(inputs, stored, units);

function isChanged(set: SetDraft, stored: SessionExerciseSet, units: SetUnits) {
  const wasDone = stored.status === "completed";
  if (set.done !== wasDone) {
    return true;
  }
  const before = toMetricInputs(stored, units);
  return set.done && SET_METRIC_FIELDS.some(({ metric }) => set.inputs[metric] !== before[metric]);
}

/** The request for everything that differs from the stored workout; empty if nothing does. */
export function correctionRequest(
  session: SessionWithExercises,
  exercises: ExerciseDraft[],
  loadUnit: LoadUnit,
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
    const units: SetUnits = { load: loadUnit, distance: exercise.distanceUnit };
    // As in the manual Log, a new row left blank is no set (ADR-042).
    const added = exercise.sets
      .filter((set) => !set.stored && !isBlankSet(set.inputs))
      .map((set) => valuesOf(set, units));
    if (exercise.rowId) {
      const rowId = exercise.rowId;
      request.added_sets.push(...added.map((set) => ({ exercise_row_id: rowId, ...set })));
    } else if (exercise.exerciseId) {
      request.added_exercises.push({ exercise_id: exercise.exerciseId, sets: added });
    }
    for (const set of exercise.sets) {
      if (set.stored && isChanged(set, set.stored, units)) {
        request.sets.push({
          id: set.stored.id,
          ...(set.done
            ? { status: "completed" as const, ...valuesOf(set, units) }
            : { status: "skipped" as const }),
        });
      }
    }
  }
  return Object.fromEntries(Object.entries(request).filter(([, part]) => part.length > 0));
}
