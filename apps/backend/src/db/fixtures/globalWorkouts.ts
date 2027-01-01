import fs from "node:fs";
import path from "node:path";
import type {
  SessionBlockInput,
  SessionSetPlannedValues,
} from "../../modules/sessions/sessions.types.js";
import type { WorkoutStructureInput } from "../../modules/workouts/workouts.types.js";

type Target = Partial<SessionSetPlannedValues>;

/** An exercise by name, with either the same target for every set or one per set. */
interface CatalogWorkoutExercise {
  exercise: string;
  /** The block it belongs to; each round is then one set. */
  block?: number;
  /** Sets of an exercise outside a block. */
  sets?: number;
  target?: Target;
  targets?: Target[];
}

/** One entry of `global-workouts.json`, which is edited by hand (ADR-086). */
export interface CatalogWorkout {
  id: string;
  name: string;
  description: string;
  planned_duration_min: number;
  blocks?: SessionBlockInput[];
  exercises: CatalogWorkoutExercise[];
}

const readFixture = <T>(file: string): T[] =>
  JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8")) as T[];

export const loadGlobalWorkouts = () => readFixture<CatalogWorkout>("global-workouts.json");

/**
 * A catalogue entry as a request would plan it: exercise ids, and every set written out.
 * As in the workout editor, an interval's work and a block's rest become each round's
 * targets (ADR-046).
 */
export function toWorkoutStructure({
  name,
  blocks = [],
  exercises,
}: CatalogWorkout): WorkoutStructureInput {
  const ids = new Map(
    readFixture<{ id: string; name: string }>("global-exercises.json").map((exercise) => [
      exercise.name,
      exercise.id,
    ]),
  );
  return {
    blocks,
    exercises: exercises.map(({ exercise, block: ref, sets = 1, target = {}, targets }, index) => {
      const exerciseId = ids.get(exercise);
      const block = blocks.find((candidate) => candidate.ref === ref);
      if (!exerciseId || (ref !== undefined && !block)) {
        throw new Error(`${name}: unknown exercise or block for ${exercise}`);
      }
      const given = targets ?? Array.from({ length: block?.rounds ?? sets }, () => target);
      const fromBlock: Target = {
        ...(block?.kind === "interval" ? { duration_sec: block.work_sec } : {}),
        ...(block?.rest_sec ? { rest_sec: block.rest_sec } : {}),
      };
      return {
        exercise_id: exerciseId,
        order: index + 1,
        block_ref: ref ?? null,
        sets: given.map((planned, setIndex) => ({
          order: setIndex + 1,
          planned: { ...planned, ...fromBlock },
        })),
      };
    }),
  };
}
