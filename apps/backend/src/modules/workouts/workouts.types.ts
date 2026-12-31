import type { DistanceProfile, ExerciseMeasure } from "@fitvibe/contracts";
import type { SessionBlock, SessionSetPlannedValues } from "../sessions/sessions.types.js";
import type { WORKOUT_LIST_SCOPES, WORKOUT_VISIBILITIES } from "./workouts.schemas.js";

export type WorkoutVisibility = (typeof WORKOUT_VISIBILITIES)[number];
export type WorkoutListScope = (typeof WORKOUT_LIST_SCOPES)[number];

/** A row of `workout_templates` (ADR-052). */
export interface WorkoutTemplateRow {
  id: string;
  owner_id: string;
  source_session_id: string;
  name: string;
  visibility: WorkoutVisibility;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

/** One workout as the Library shows it. */
export interface WorkoutCard {
  id: string;
  name: string;
  visibility: WorkoutVisibility;
  owner: { id: string; username: string; displayName: string };
  isOwner: boolean;
  plannedDurationMin: number;
  exerciseCount: number;
  /** Exercise type codes the workout trains, which the client maps to Vibes. */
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
