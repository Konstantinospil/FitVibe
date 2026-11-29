import { apiClient } from "./httpApi";
import type { VibeKey } from "../constants/vibes";

/*
 * Progress API (FR-007). Shapes follow the backend's progress.types.ts; the
 * server reads completed sets of completed workouts only (ADR-042).
 */

/** Periods the server accepts, in days. */
export const PROGRESS_PERIODS = [7, 30, 90] as const;
export type ProgressPeriod = (typeof PROGRESS_PERIODS)[number];

export const TREND_GROUPINGS = ["day", "week", "month"] as const;
export type TrendGroupBy = (typeof TREND_GROUPINGS)[number];

/**
 * What a progress request covers: a preset period, or calendar dates
 * (YYYY-MM-DD, UTC, both included; at most TRAINING_DATA_CONFIG.progressMaxRangeDays).
 */
export type ProgressRangeQuery = { period: ProgressPeriod } | { from: string; to: string };

/** The range a response covers, as the server resolved it. */
export interface ProgressRangeEcho {
  /** Length in days. */
  period: number;
  /** ISO bounds; `from` ≤ completed ≤ `to`. */
  from: string;
  to: string;
}

export interface ProgressSummary extends ProgressRangeEcho {
  sessions_completed: number;
  total_reps: number;
  /** Repetitions × load, in kilograms. */
  total_volume: number;
  /** Workout time from start to finish, less pauses. */
  total_duration_min: number;
  avg_volume_per_session: number;
  /** Days in a row with a completed workout; today counts once it is over or trained. */
  current_streak_days: number;
}

export interface TrendPoint {
  /** Start of the day or week (ISO, UTC). */
  date: string;
  sessions: number;
  volume: number;
}

export interface ProgressTrends extends ProgressRangeEcho {
  group_by: TrendGroupBy;
  data: TrendPoint[];
}

export interface PersonalRecord {
  exercise_id: string | null;
  exercise_name: string | null;
  heaviest: { weight_kg: number; reps: number | null; achieved_at: string } | null;
  most_reps: { reps: number; weight_kg: number | null; achieved_at: string } | null;
}

export interface PersonalRecords {
  data: PersonalRecord[];
}

export async function getProgressSummary(range: ProgressRangeQuery): Promise<ProgressSummary> {
  const res = await apiClient.get<ProgressSummary>("/api/v1/progress/summary", {
    params: range,
  });
  return res.data;
}

export async function getProgressTrends(
  range: ProgressRangeQuery,
  groupBy: TrendGroupBy,
): Promise<ProgressTrends> {
  const res = await apiClient.get<ProgressTrends>("/api/v1/progress/trends", {
    params: { ...range, group_by: groupBy },
  });
  return res.data;
}

export async function getPersonalRecords(): Promise<PersonalRecords> {
  const res = await apiClient.get<PersonalRecords>("/api/v1/progress/records");
  return res.data;
}

/** One Vibe in Vibe balance (FR-015). Every number comes from the server. */
export interface VibeBalanceEntry {
  vibe: VibeKey;
  /** Share of the range's training impact, 0–1; null when nothing was trained. */
  share: number | null;
  sessions: number;
  level: number;
  level_change: number;
  /** ADR-041 form at the end of the range, 0–1; null when the Vibe was never trained. */
  form: number | null;
  last_trained_at: string | null;
}

export interface VibeBalance extends ProgressRangeEcho {
  sessions: number;
  vibes: VibeBalanceEntry[];
}

export async function getVibeBalance(range: ProgressRangeQuery): Promise<VibeBalance> {
  const res = await apiClient.get<VibeBalance>("/api/v1/progress/vibe-balance", { params: range });
  return res.data;
}

export interface VibePointsTrendPoint {
  month: string;
  points: number;
}

export interface VibePointsSeries {
  type_code: string;
  points: number;
  trend: VibePointsTrendPoint[];
}

export interface VibePointsResponse {
  period_months: number;
  months: string[];
  overall: {
    points: number;
    trend: VibePointsTrendPoint[];
  };
  vibes: VibePointsSeries[];
}

export async function getVibePoints(periodMonths: number = 12): Promise<VibePointsResponse> {
  const res = await apiClient.get<VibePointsResponse>("/api/v1/progress/vibes", {
    params: { months: periodMonths },
  });
  return res.data;
}

/**
 * The progress report for a range as a CSV file (UTF-8, CRLF). Workouts marked
 * private are left out unless `includePrivate` (FR-007).
 */
export async function exportProgress(
  range: ProgressRangeQuery,
  groupBy: TrendGroupBy,
  includePrivate: boolean,
): Promise<Blob> {
  const res = await apiClient.get<Blob>("/api/v1/progress/export", {
    params: { format: "csv", ...range, group_by: groupBy, include_private: includePrivate },
    responseType: "blob",
  });
  return res.data;
}
