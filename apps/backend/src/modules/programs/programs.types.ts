import type { LIBRARY_LIST_SCOPES } from "../workouts/workouts.schemas.js";
import type { WorkoutVisibility } from "../workouts/workouts.types.js";
import type { DURATION_PROGRAM_TYPE, PROGRAM_PHASE_KINDS } from "./programs.schemas.js";

export type ProgramType = typeof DURATION_PROGRAM_TYPE;
export type ProgramPhaseKind = (typeof PROGRAM_PHASE_KINDS)[number];
/** Programs are listed and shared like athletes' workouts (ADR-081 §3). */
export type ProgramListScope = (typeof LIBRARY_LIST_SCOPES)[number];

/** A row of `programs`. */
export interface ProgramRow {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  type: ProgramType;
  visibility: WorkoutVisibility;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface ProgramVariantRow {
  id: string;
  program_id: string;
  name: string;
  order_index: number;
  sessions_per_week: number;
}

export interface ProgramPhaseRow {
  id: string;
  variant_id: string;
  kind: ProgramPhaseKind;
  order_index: number;
  weeks: number;
}

export interface ProgramSessionRow {
  id: string;
  variant_id: string;
  week_number: number;
  order_index: number;
  template_id: string;
  /** A `numeric` column, which the driver returns as text. */
  load_factor: string | number;
}

/** What a card says about a variant. */
export interface ProgramVariantSummary {
  id: string;
  name: string;
  weekCount: number;
  sessionsPerWeek: number;
}

/** One program as the Library shows it. */
export interface ProgramCard {
  id: string;
  name: string;
  description: string | null;
  type: ProgramType;
  visibility: WorkoutVisibility;
  owner: { id: string; username: string; displayName: string };
  isOwner: boolean;
  variants: ProgramVariantSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface ProgramVariant extends ProgramVariantSummary {
  phases: Array<{ kind: ProgramPhaseKind; weeks: number }>;
  weeks: Array<{ week: number; sessions: Array<{ workoutId: string; loadFactor: number }> }>;
}

/** A program with every week, and the workouts its sessions point to. */
export interface ProgramDetail extends ProgramCard {
  variants: ProgramVariant[];
  workouts: Array<{
    id: string;
    name: string;
    plannedDurationMin: number;
    /** Who made a copied workout; null for the owner's own and for global ones. */
    creatorName: string | null;
  }>;
}

export interface ProgramList {
  data: ProgramCard[];
  total: number;
  limit: number;
  offset: number;
}
