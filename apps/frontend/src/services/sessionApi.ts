import axios from "axios";
import type {
  ExerciseMeasure,
  SessionBlockKind,
  SessionCompletionOutcome,
  SessionExerciseStatus,
  SessionSetSource,
  SessionSetStatus,
  SessionStatus,
  SessionVisibility,
} from "@fitvibe/contracts";
import { apiClient } from "./httpApi";
import type { DistanceProfile } from "../lib/units/distance";

// Sessions API (extending from earlier types)
export type {
  SessionBlockKind,
  SessionCompletionOutcome,
  SessionExerciseStatus,
  SessionSetSource,
  SessionSetStatus,
  SessionStatus,
  SessionVisibility,
};

/** A set's prescription (ADR-042). The top-level set fields hold performed values. */
export interface SessionSetPlannedValues {
  reps?: number | null;
  weight_kg?: number | null;
  distance_m?: number | null;
  duration_sec?: number | null;
  rpe?: number | null;
  rest_sec?: number | null;
}

export interface SessionExerciseAttributes {
  sets?: number | null;
  reps?: number | null;
  load?: number | null;
  distance_m?: number | null;
  duration?: string | null;
  rpe?: number | null;
  rest?: string | null;
  extras?: Record<string, unknown>;
}

export interface SessionExerciseActualAttributes extends SessionExerciseAttributes {
  recorded_at?: string | null;
}

export interface SessionExerciseSet {
  id: string;
  order_index: number;
  /** Only completed sets are performed work (ADR-042). */
  status: SessionSetStatus;
  source: SessionSetSource;
  planned: SessionSetPlannedValues | null;
  reps?: number | null;
  weight_kg?: number | null;
  distance_m?: number | null;
  duration_sec?: number | null;
  rpe?: number | null;
  rest_sec?: number | null;
  /** Optional result of a completed set, in beats per minute. */
  heart_rate_bpm?: number | null;
  /** ADR-043: seconds worked on a completed set in a live workout, without rest and pauses. */
  work_sec?: number | null;
  extras?: Record<string, unknown>;
  recorded_at?: string | null;
  notes?: string | null;
  created_at?: string;
}

export interface SessionExercise {
  id: string;
  session_id: string;
  exercise_id?: string | null;
  exercise_name?: string | null;
  /** ADR-083: which distance units suit the exercise. */
  distance_profile?: DistanceProfile | null;
  /** ADR-085: decides which fields its sets have; null once the exercise is gone. */
  measure?: ExerciseMeasure | null;
  order_index: number;
  status: SessionExerciseStatus;
  source: SessionSetSource;
  notes?: string | null;
  planned?: SessionExerciseAttributes | null;
  actual?: SessionExerciseActualAttributes | null;
  sets: SessionExerciseSet[];
  /** ADR-046: the interval or circuit block this exercise belongs to. */
  block_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** ADR-046: groups consecutive exercises; each round of a member is one of its sets. */
export interface SessionBlock {
  id: string;
  kind: SessionBlockKind;
  name: string | null;
  rounds: number;
  /** Work per member and round; set for every interval block. */
  work_sec: number | null;
  /** Rest after each member's work. */
  rest_sec: number | null;
  /** Rest between rounds. */
  round_rest_sec: number | null;
}

/** A block in a request; `ref` links it to its members' `block_ref` in that request. */
export interface SessionBlockInput extends Omit<SessionBlock, "id" | "name"> {
  ref: number;
  name?: string | null;
}

export interface Session {
  id: string;
  owner_id: string;
  plan_id?: string | null;
  title?: string | null;
  planned_at: string;
  /** Planned length in minutes; the session occupies [planned_at, planned_at + length). */
  planned_duration_min: number;
  status: SessionStatus;
  visibility: SessionVisibility;
  /** The plan's instructions. */
  notes?: string | null;
  /** ADR-044: what the athlete wrote after the workout. */
  result_note?: string | null;
  recurrence_rule?: string | null;
  /** The shared workout this one was copied from (US-3.6), if any. */
  source_session_id?: string | null;
  /** Who the workout was copied from, while that account is active (US-3.6). */
  source_creator?: { username: string; display_name: string } | null;
  /** The Library workout this session was planned from (ADR-052), if any. */
  template_id?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  completion_outcome?: SessionCompletionOutcome | null;
  /** ADR-043: start of the current pause, or null while running. */
  paused_at?: string | null;
  /** ADR-043: total length of finished pauses, in seconds. */
  paused_seconds?: number;
  /** ADR-043: when the set to do now started; in the future while its rest runs. */
  set_started_at?: string | null;
  calories?: number | null;
  points?: number | null;
  deleted_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** List API provides a summary; only the single-session API includes exercises. */
export interface SessionListItem extends Session {
  exercise_count: number;
}

/** ADR-045: water in millilitres, or food energy in kilocalories. */
export type IntakeKind = "water" | "energy";

export interface SessionIntakeEntry {
  id: string;
  kind: IntakeKind;
  amount: number;
  recorded_at: string;
}

/** What the athlete drank and ate during a workout; only its owner receives it. */
export interface SessionIntake {
  entries: SessionIntakeEntry[];
  totals: { water_ml: number; energy_kcal: number };
}

/** The workout photo (ADR-044); only its owner receives it. */
export interface SessionPhoto {
  id: string;
  /** Owner-only image path; a replaced photo has a new one. */
  url: string;
  mime_type: string;
  bytes: number;
  uploaded_at: string;
}

export interface SessionWithExercises extends Session {
  exercises: SessionExercise[];
  /** ADR-046: in the order of their first member. */
  blocks?: SessionBlock[];
  photo?: SessionPhoto | null;
  intake?: SessionIntake | null;
  /** ADR-052: on the owner's reads, the Library workout saved from this session, or null. */
  saved_workout?: { id: string; name: string } | null;
}

export interface SessionQuery {
  status?: SessionStatus;
  plan_id?: string;
  planned_from?: string;
  planned_to?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface SessionsListResponse {
  data: SessionListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface SessionExerciseInput {
  id?: string;
  exercise_id?: string | null;
  order: number;
  notes?: string | null;
  planned?: SessionExerciseAttributes | null;
  actual?: SessionExerciseActualAttributes | null;
  sets?: Array<{
    id?: string;
    order: number;
    status?: SessionSetStatus;
    source?: SessionSetSource;
    planned?: SessionSetPlannedValues | null;
    reps?: number | null;
    weight_kg?: number | null;
    distance_m?: number | null;
    duration_sec?: number | null;
    rpe?: number | null;
    rest_sec?: number | null;
    heart_rate_bpm?: number | null;
    extras?: Record<string, unknown>;
    recorded_at?: string | null;
    notes?: string | null;
  }>;
  /** ADR-046: the `ref` of this exercise's block in the same request. */
  block_ref?: number | null;
}

export interface CreateSessionRequest {
  /** "completed" logs a past workout in one request (ADR-042). */
  status?: "planned" | "completed";
  completion_outcome?: SessionCompletionOutcome;
  plan_id?: string | null;
  title?: string | null;
  planned_at: string;
  planned_duration_min?: number;
  visibility?: SessionVisibility;
  notes?: string | null;
  /** Only with status "completed". */
  result_note?: string | null;
  /** Energy used, in kilocalories; only for a completed workout (ADR-086). */
  calories?: number | null;
  recurrence_rule?: string | null;
  exercises?: SessionExerciseInput[];
  /** ADR-046: interval and circuit blocks of the exercises. */
  blocks?: SessionBlockInput[];
  /** What was drunk and eaten; only with status "completed" (ADR-045). */
  intake?: { kind: IntakeKind; amount: number }[];
}

export interface UpdateSessionRequest {
  plan_id?: string | null;
  title?: string | null;
  planned_at?: string;
  planned_duration_min?: number;
  status?: SessionStatus;
  completion_outcome?: SessionCompletionOutcome;
  visibility?: SessionVisibility;
  notes?: string | null;
  /** Only when the session is, or becomes, completed. */
  result_note?: string | null;
  recurrence_rule?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  calories?: number | null;
  exercises?: SessionExerciseInput[];
  /** ADR-046: replaced together with the exercises; only sent with them. */
  blocks?: SessionBlockInput[];
}

export interface CloneSessionRequest {
  planned_at?: string;
  date_offset_days?: number;
  title?: string | null;
  notes?: string | null;
  visibility?: SessionVisibility;
  recurrence_rule?: string | null;
  plan_id?: string | null;
  include_actual?: boolean;
}

export async function listSessions(params?: SessionQuery): Promise<SessionsListResponse> {
  const res = await apiClient.get<SessionsListResponse>("/api/v1/sessions", { params });
  return res.data;
}

export async function getSession(sessionId: string): Promise<SessionWithExercises> {
  const res = await apiClient.get<SessionWithExercises>(`/api/v1/sessions/${sessionId}`);
  return res.data;
}

/** How one Vibe's level moved because of a completed session (issue 289). */
export interface SessionVibeChange {
  domain_code: string;
  previous_level: number;
  new_level: number;
  change: number;
  /** Points the session earned on the Vibe. */
  points: number;
}

export interface SessionVibeChanges {
  session_id: string;
  changes: SessionVibeChange[];
}

/** Owner only; empty until the session's points are processed. */
export async function getSessionVibeChanges(sessionId: string): Promise<SessionVibeChanges> {
  const res = await apiClient.get<SessionVibeChanges>(`/api/v1/sessions/${sessionId}/vibe-changes`);
  return res.data;
}

export async function createSession(payload: CreateSessionRequest): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>("/api/v1/sessions", payload);
  return res.data;
}

/** The performed values of a set in a correction; blank ones are null. */
export interface CorrectedSetValues {
  reps?: number | null;
  weight_kg?: number | null;
  distance_m?: number | null;
  duration_sec?: number | null;
  rpe?: number | null;
  heart_rate_bpm?: number | null;
}

/** ADR-073: only what changes in a completed workout. */
export interface CorrectSessionRequest {
  performed?: { started_at: string; duration_min: number };
  sets?: Array<CorrectedSetValues & { id: string; status: "completed" | "skipped" }>;
  added_sets?: Array<CorrectedSetValues & { exercise_row_id: string }>;
  added_exercises?: Array<{ exercise_id: string; sets: CorrectedSetValues[] }>;
  removed_set_ids?: string[];
  removed_exercise_row_ids?: string[];
}

/** Saves the correction as a whole or not at all; the same key adds nothing twice. */
export async function correctSession(
  sessionId: string,
  payload: CorrectSessionRequest,
  idempotencyKey: string,
): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/correct`,
    payload,
    { headers: { "Idempotency-Key": idempotencyKey } },
  );
  return res.data;
}

export async function updateSession(
  sessionId: string,
  payload: UpdateSessionRequest,
): Promise<SessionWithExercises> {
  const res = await apiClient.patch<SessionWithExercises>(`/api/v1/sessions/${sessionId}`, payload);
  return res.data;
}

/**
 * IDs of the sessions that block a reschedule, when the server rejected it with
 * `E.SESSION.SCHEDULE_CONFLICT`; null for every other error.
 */
export function getScheduleConflictIds(error: unknown): string[] | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 422) {
    return null;
  }
  const body: unknown = error.response.data;
  if (typeof body !== "object" || body === null || !("error" in body)) {
    return null;
  }
  const payload = (body as { error?: { code?: unknown; details?: unknown } }).error;
  if (payload?.code !== "E.SESSION.SCHEDULE_CONFLICT") {
    return null;
  }
  const details = payload.details as { conflictingSessionIds?: unknown } | undefined;
  const ids = details?.conflictingSessionIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

export async function deleteSession(sessionId: string): Promise<void> {
  await apiClient.delete(`/api/v1/sessions/${sessionId}`);
}

/** Records water or food energy for a started or completed workout (ADR-045). */
export async function addIntakeEntry(
  sessionId: string,
  entry: { kind: IntakeKind; amount: number },
): Promise<SessionIntake> {
  const res = await apiClient.post<SessionIntake>(`/api/v1/sessions/${sessionId}/intake`, entry);
  return res.data;
}

export async function deleteIntakeEntry(
  sessionId: string,
  entryId: string,
): Promise<SessionIntake> {
  const res = await apiClient.delete<SessionIntake>(
    `/api/v1/sessions/${sessionId}/intake/${entryId}`,
  );
  return res.data;
}

/** Adds or replaces the photo of a completed workout (ADR-044). */
export async function uploadSessionPhoto(sessionId: string, photo: File): Promise<SessionPhoto> {
  const formData = new FormData();
  formData.append("photo", photo);
  const res = await apiClient.post<SessionPhoto>(`/api/v1/sessions/${sessionId}/photo`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function deleteSessionPhoto(sessionId: string): Promise<void> {
  await apiClient.delete(`/api/v1/sessions/${sessionId}/photo`);
}

export async function cloneSession(
  sessionId: string,
  payload?: CloneSessionRequest,
): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/clone`,
    payload ?? {},
  );
  return res.data;
}

export interface SessionEstimate {
  activeDurationSec: number | null;
  restDurationSec: number;
  minimumTotalDurationSec: number | null;
  complete: boolean;
  missingInputs: string[];
}

export async function getSessionEstimate(sessionId: string): Promise<SessionEstimate> {
  const res = await apiClient.get<SessionEstimate>(`/api/v1/sessions/${sessionId}/estimate`);
  return res.data;
}

// Live workout execution (ADR-043): each command returns the whole session.

export interface RecordSetRequest {
  status: "completed" | "skipped";
  reps?: number | null;
  weight_kg?: number | null;
  distance_m?: number | null;
  duration_sec?: number | null;
  rpe?: number | null;
  rest_sec?: number | null;
  heart_rate_bpm?: number | null;
  notes?: string | null;
  /** The timed round ran out: the server records it as of the end of its work time (ADR-069). */
  at_work_end?: boolean;
}

export async function recordSet(
  sessionId: string,
  setId: string,
  payload: RecordSetRequest,
): Promise<SessionWithExercises> {
  const res = await apiClient.patch<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/sets/${setId}`,
    payload,
  );
  return res.data;
}

/** One key per athlete action, so a retried request adds the set only once. */
export async function addSessionSet(
  sessionId: string,
  exerciseRowId: string,
  planned: SessionSetPlannedValues | null,
  idempotencyKey: string,
): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/exercises/${exerciseRowId}/sets`,
    planned ? { planned } : {},
    { headers: { "Idempotency-Key": idempotencyKey } },
  );
  return res.data;
}

/** Before the exercise that is due, or after everything else. */
export type AddedExercisePosition = "now" | "end";

export async function addSessionExercise(
  sessionId: string,
  exerciseId: string,
  position: AddedExercisePosition,
  idempotencyKey: string,
): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/exercises`,
    { exercise_id: exerciseId, position },
    { headers: { "Idempotency-Key": idempotencyKey } },
  );
  return res.data;
}

export async function skipSessionExercise(
  sessionId: string,
  exerciseRowId: string,
): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/exercises/${exerciseRowId}/skip`,
  );
  return res.data;
}

export async function pauseSession(sessionId: string): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(`/api/v1/sessions/${sessionId}/pause`);
  return res.data;
}

/** Starts the current set's timer again, which also ends a running rest. */
export async function restartSetTimer(sessionId: string): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(
    `/api/v1/sessions/${sessionId}/set-timer/restart`,
  );
  return res.data;
}

export async function resumeSession(sessionId: string): Promise<SessionWithExercises> {
  const res = await apiClient.post<SessionWithExercises>(`/api/v1/sessions/${sessionId}/resume`);
  return res.data;
}
