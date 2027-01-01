import type { ExerciseMeasure } from "@fitvibe/contracts";
import { apiClient } from "./httpApi";
import type { DistanceProfile } from "../lib/units/distance";
import type { SessionBlock, SessionSetPlannedValues, SessionWithExercises } from "./sessionApi";

/** Reusable workouts in the Library (ADR-052, US-4.6). */
export type WorkoutVisibility = "private" | "public";
export type WorkoutListScope = "mine" | "public" | "global";

export interface WorkoutCard {
  id: string;
  name: string;
  visibility: WorkoutVisibility;
  /** Null for a global workout, which belongs to everyone (ADR-086). */
  owner: { id: string; username: string; displayName: string } | null;
  /** What a global workout is about. */
  description: string | null;
  isOwner: boolean;
  plannedDurationMin: number;
  exerciseCount: number;
  /** The main Vibes of its exercises. */
  typeCodes: string[];
  createdAt: string;
  updatedAt: string;
}

/** A workout with its planned structure; never what its owner actually did. */
export interface WorkoutDetail extends WorkoutCard {
  exercises: Array<{
    order: number;
    exerciseId: string | null;
    name: string | null;
    typeCode: string | null;
    blockId: string | null;
    distanceProfile?: DistanceProfile | null;
    measure?: ExerciseMeasure | null;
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

export async function listWorkouts(params: {
  scope: WorkoutListScope;
  limit: number;
  offset: number;
}): Promise<WorkoutList> {
  const res = await apiClient.get<WorkoutList>("/api/v1/workouts", { params });
  return res.data;
}

export async function getWorkout(id: string): Promise<WorkoutDetail> {
  const res = await apiClient.get<WorkoutDetail>(`/api/v1/workouts/${id}`);
  return res.data;
}

/** Saves a session as a workout; returns the existing one if it was saved before. */
export async function saveWorkout(payload: {
  session_id: string;
  name?: string;
}): Promise<WorkoutCard> {
  const res = await apiClient.post<WorkoutCard>("/api/v1/workouts", payload);
  return res.data;
}

export async function updateWorkout(
  id: string,
  payload: { name?: string; visibility?: WorkoutVisibility },
): Promise<WorkoutCard> {
  const res = await apiClient.patch<WorkoutCard>(`/api/v1/workouts/${id}`, payload);
  return res.data;
}

/** Removes a workout from the Library; its sessions stay. */
export async function removeWorkout(id: string): Promise<void> {
  await apiClient.delete(`/api/v1/workouts/${id}`);
}

/** Plans a workout as a new private session at `plannedAt` (ISO date-time). */
export async function planWorkout(id: string, plannedAt: string): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(`/api/v1/workouts/${id}/plan`, {
    planned_at: plannedAt,
  });
  return res.data;
}
