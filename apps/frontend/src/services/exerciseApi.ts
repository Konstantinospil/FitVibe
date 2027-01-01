import type { BodyPart, Equipment, ExerciseMeasure, VibeCode } from "@fitvibe/contracts";
import { apiClient } from "./httpApi";
import type { DistanceProfile } from "../lib/units/distance";

/** What an exercise is (ADR-085). */
interface ExerciseDefinition {
  name: string;
  measure: ExerciseMeasure;
  main_vibe: VibeCode;
  second_vibe: VibeCode | null;
  main_body_part: BodyPart | null;
  auxiliary_body_part: BodyPart | null;
  equipment: Equipment[];
  is_public: boolean;
  description_en: string | null;
  description_de: string | null;
  distance_profile: DistanceProfile | null;
}

export interface Exercise extends ExerciseDefinition {
  id: string;
  owner_id: string | null;
  created_at?: string;
  updated_at?: string;
  archived_at?: string | null;
}

export type UpdateExerciseRequest = Partial<ExerciseDefinition>;

export type CreateExerciseRequest = UpdateExerciseRequest &
  Pick<ExerciseDefinition, "name" | "measure" | "main_vibe">;

export interface ExerciseQuery {
  q?: string;
  measure?: ExerciseMeasure;
  /** The main or the second Vibe. */
  vibe?: VibeCode;
  /** The main or the auxiliary body part. */
  body_part?: BodyPart;
  equipment?: Equipment;
  include_archived?: boolean;
  limit?: number;
  offset?: number;
  owner_id?: string | null;
  is_public?: boolean;
}

export interface ExercisesListResponse {
  data: Exercise[];
  total: number;
  limit: number;
  offset: number;
}

export async function listExercises(params?: ExerciseQuery): Promise<ExercisesListResponse> {
  const res = await apiClient.get<ExercisesListResponse>("/api/v1/exercises", { params });
  return res.data;
}

export async function getExercise(exerciseId: string): Promise<Exercise> {
  const res = await apiClient.get<Exercise>(`/api/v1/exercises/${exerciseId}`);
  return res.data;
}

export async function createExercise(payload: CreateExerciseRequest): Promise<Exercise> {
  const res = await apiClient.post<Exercise>("/api/v1/exercises", payload);
  return res.data;
}

export async function updateExercise(
  exerciseId: string,
  payload: UpdateExerciseRequest,
): Promise<Exercise> {
  const res = await apiClient.put<Exercise>(`/api/v1/exercises/${exerciseId}`, payload);
  return res.data;
}

export async function deleteExercise(exerciseId: string): Promise<void> {
  await apiClient.delete(`/api/v1/exercises/${exerciseId}`);
}
