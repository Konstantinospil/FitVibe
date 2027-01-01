import type { DistanceProfile, ExerciseMeasure } from "@fitvibe/contracts";
import type {
  CreateSessionDTO,
  SessionBlock,
  SessionSetPlannedValues,
} from "../sessions/sessions.types.js";
import type { WORKOUT_LIST_SCOPES, WORKOUT_VISIBILITIES } from "./workouts.schemas.js";

export type WorkoutVisibility = (typeof WORKOUT_VISIBILITIES)[number];
export type WorkoutListScope = (typeof WORKOUT_LIST_SCOPES)[number];

/** What a global workout plans, as a request would (ADR-086). */
export type WorkoutStructureInput = Required<Pick<CreateSessionDTO, "exercises" | "blocks">>;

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
