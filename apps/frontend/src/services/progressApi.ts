import { apiClient } from "./httpApi";

/*
 * Progress API (FR-007). Shapes follow the backend's progress.types.ts; the
 * server reads completed sets of completed workouts only (ADR-042).
 */

/** Periods the server accepts, in days. */
export const PROGRESS_PERIODS = [7, 30, 90] as const;
export type ProgressPeriod = (typeof PROGRESS_PERIODS)[number];

export const TREND_GROUPINGS = ["day", "week"] as const;
export type TrendGroupBy = (typeof TREND_GROUPINGS)[number];

export interface ProgressSummary {
  period: number;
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

export interface ProgressTrends {
  period: number;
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

export async function getProgressSummary(period: ProgressPeriod): Promise<ProgressSummary> {
  const res = await apiClient.get<ProgressSummary>("/api/v1/progress/summary", {
    params: { period },
  });
  return res.data;
}

export async function getProgressTrends(
  period: ProgressPeriod,
  groupBy: TrendGroupBy,
): Promise<ProgressTrends> {
  const res = await apiClient.get<ProgressTrends>("/api/v1/progress/trends", {
    params: { period, group_by: groupBy },
  });
  return res.data;
}

export async function getPersonalRecords(): Promise<PersonalRecords> {
  const res = await apiClient.get<PersonalRecords>("/api/v1/progress/records");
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

/** The progress report for a period as a CSV file. */
export async function exportProgress(period: ProgressPeriod, groupBy: TrendGroupBy): Promise<Blob> {
  const res = await apiClient.get<Blob>("/api/v1/progress/export", {
    params: { format: "csv", period, group_by: groupBy },
    responseType: "blob",
  });
  return res.data;
}
