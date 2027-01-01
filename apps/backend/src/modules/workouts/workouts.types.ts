import type { DistanceProfile, ExerciseMeasure } from "@fitvibe/contracts";
import type {
  CreateSessionDTO,
  SessionBlock,
  SessionExerciseInput,
  SessionSetPlannedValues,
} from "../sessions/sessions.types.js";
import type { WORKOUT_LIST_SCOPES, WORKOUT_VISIBILITIES } from "./workouts.schemas.js";

export type WorkoutVisibility = (typeof WORKOUT_VISIBILITIES)[number];
export type WorkoutListScope = (typeof WORKOUT_LIST_SCOPES)[number];

/** What a global or copied workout plans, as a request would (ADR-086). */
export interface WorkoutStructureInput extends Required<Pick<CreateSessionDTO, "blocks">> {
  exercises: Array<
    SessionExerciseInput & {
      /** Copies only: the name at that time, in case the exercise is deleted. */
      exercise_name?: string | null;
    }
  >;
}

interface WorkoutRowBase {
  id: string;
  name: string;
  visibility: WorkoutVisibility;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

/** A row of `workout_templates` that points to a session of its owner (ADR-052). */
export interface WorkoutTemplateRow extends WorkoutRowBase {
  owner_id: string;
  source_session_id: string;
  structure?: null;
}

/** A row without an owner, which holds its structure itself (ADR-086). */
export interface GlobalWorkoutRow extends WorkoutRowBase {
  owner_id: null;
  source_session_id: null;
  structure: WorkoutStructureInput;
}

/**
 * A workout of somebody else, or a global one, in a program of `owner_id` (ADR-086).
 * Only that program shows it; it isn't in the Library.
 */
export interface WorkoutCopyRow extends WorkoutRowBase {
  owner_id: string;
  source_session_id: null;
  structure: WorkoutStructureInput;
  description: string | null;
  planned_duration_min: number;
  copied_from_id: string | null;
}

/** One workout as the Library shows it. */
export interface WorkoutCard {
  id: string;
  name: string;
  visibility: WorkoutVisibility;
  /** Null for a global workout (ADR-086). */
  owner: { id: string; username: string; displayName: string } | null;
  /** What a global workout is about; athletes' own ones have none. */
  description: string | null;
  isOwner: boolean;
  plannedDurationMin: number;
  exerciseCount: number;
  /** The main Vibes of its exercises. */
  typeCodes: string[];
  createdAt: string;
  updatedAt: string;
}

/** A workout with its planned structure; what the owner actually did is never included. */
export interface WorkoutDetail extends WorkoutCard {
  exercises: Array<{
    order: number;
    exerciseId: string | null;
    name: string | null;
    typeCode: string | null;
    blockId: string | null;
    /** ADR-083: the units that suit the exercise. */
    distanceProfile: DistanceProfile | null;
    measure: ExerciseMeasure | null;
    sets: Array<{ order: number; planned: SessionSetPlannedValues | null }>;
  }>;
  blocks: SessionBlock[];
}

export interface WorkoutList {
  data: WorkoutCard[];
  total: number;
  limit: number;
  offset: number;
}
