import type {
  BodyPart,
  DistanceProfile,
  Equipment,
  ExerciseMeasure,
  VibeCode,
} from "@fitvibe/contracts";
import { VIBE_DOMAIN_CODES } from "../points/vibe-level.constants.js";

/**
 * Which distance units suit an exercise (ADR-083): a route in km or miles, a pool or a
 * short stretch in metres or yards, a rowing machine always in metres. Distances are
 * stored in metres in any case.
 */
export const DISTANCE_PROFILES = [
  "route",
  "pool",
  "short",
  "erg",
] as const satisfies readonly DistanceProfile[];

/**
 * What a set of each measure can hold (ADR-085). Sets, rest and effort suit all of
 * them; a result is only completed or not.
 */
export const MEASURE_METRICS = {
  distance_duration: ["distance_m", "duration_sec", "weight_kg"],
  duration: ["duration_sec", "weight_kg"],
  repetition: ["reps", "weight_kg"],
  result: [],
} as const satisfies Record<ExerciseMeasure, readonly string[]>;

export const EXERCISE_MEASURES = Object.keys(MEASURE_METRICS) as [
  ExerciseMeasure,
  ...ExerciseMeasure[],
];

export const EXERCISE_VIBES = VIBE_DOMAIN_CODES;

/** In the order that breaks ties on the calendar. */
export const BODY_PARTS = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "core",
  "legs",
  "full_body",
] as const satisfies readonly BodyPart[];

export const EQUIPMENT = [
  "backpack",
  "balance_gear",
  "band",
  "barbell",
  "bench",
  "bike",
  "boat_or_board",
  "box",
  "cable",
  "cardio_machine",
  "climbing_gear",
  "climbing_wall",
  "dumbbell",
  "foam_roller_or_ball",
  "game_or_puzzle",
  "horse",
  "kettlebell",
  "ladder_or_cones",
  "machine",
  "medicine_ball",
  "parallel_bars",
  "poles",
  "pull_up_bar",
  "rings",
  "skipping_rope",
  "skis_or_skates",
  "sled",
  "sports_gear",
  "strongman_gear",
  "trap_bar",
  "wall_or_obstacle",
  "water_gear",
  "wheelchair",
] as const satisfies readonly Equipment[];

/** What describes an exercise, besides its name and owner. */
interface ExerciseDefinition {
  measure: ExerciseMeasure;
  main_vibe: VibeCode;
  second_vibe: VibeCode | null;
  main_body_part: BodyPart | null;
  auxiliary_body_part: BodyPart | null;
  equipment: Equipment[];
  distance_profile: DistanceProfile | null;
  is_public: boolean;
  description_en: string | null;
  description_de: string | null;
}

export interface Exercise extends ExerciseDefinition {
  id: string;
  name: string;
  owner_id: string | null;
  created_at?: string;
  updated_at?: string;
  archived_at?: string | null;
}

type RequiredFields = "measure" | "main_vibe";

export interface CreateExerciseDTO
  extends
    Pick<ExerciseDefinition, RequiredFields>,
    Partial<Omit<ExerciseDefinition, RequiredFields>> {
  name: string;
  owner_id?: string | null; // admin may set to specific user or null for global
}

export type UpdateExerciseDTO = Partial<Omit<CreateExerciseDTO, "owner_id">>;

export interface ExerciseQuery {
  q?: string;
  measure?: ExerciseMeasure;
  /** Matches the main and the second Vibe. */
  vibe?: VibeCode;
  /** Matches the main and the auxiliary body part. */
  body_part?: BodyPart;
  equipment?: Equipment;
  include_archived?: boolean;
  limit?: number;
  offset?: number;
  owner_id?: string | null;
  is_public?: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}
