import type { DomainCode } from "../points/points.types.js";

/** The range a response covers: its length in days and its ISO bounds. */
export interface RangeEcho {
  period: number;
  from: string;
  to: string;
}

export interface ProgressSummary extends RangeEcho {
  sessions_completed: number;
  total_reps: number;
  total_volume: number;
  total_duration_min: number;
  avg_volume_per_session: number;
  /** Consecutive days with a completed workout, up to today (see `currentStreakDays`). */
  current_streak_days: number;
}

/** The totals of a range; the summary adds the range and the streak. */
export type ProgressTotals = Omit<
  ProgressSummary,
  "current_streak_days" | "period" | "from" | "to"
>;

/** The best completed set of one exercise: heaviest load, and most repetitions. */
export interface PersonalRecord {
  exercise_id: string | null;
  exercise_name: string | null;
  heaviest: { weight_kg: number; reps: number | null; achieved_at: string } | null;
  most_reps: { reps: number; weight_kg: number | null; achieved_at: string } | null;
}

export interface PersonalRecordsPayload {
  data: PersonalRecord[];
}

export const TREND_GROUPINGS = ["day", "week", "month"] as const;
export type TrendGroupBy = (typeof TREND_GROUPINGS)[number];

export interface TrendPoint {
  date: string;
  sessions: number;
  volume: number;
}

export interface ExerciseBreakdown {
  type_code: string;
  sessions: number;
  total_reps: number;
  total_volume: number;
  total_duration_min: number;
}

export interface PlanProgress {
  id: string;
  name: string;
  progress_percent: number;
  session_count: number;
  completed_count: number;
}

export interface TrendsPayload extends RangeEcho {
  group_by: TrendGroupBy;
  data: TrendPoint[];
}

export interface ExercisesPayload extends RangeEcho {
  data: ExerciseBreakdown[];
}

export interface ProgressReport extends RangeEcho {
  generated_at: string;
  group_by: TrendGroupBy;
  /** Whether workouts marked private are counted (FR-007: excluded unless asked). */
  include_private: boolean;
  summary: ProgressTotals;
  trends: TrendPoint[];
  exercises: ExerciseBreakdown[];
  plans: PlanProgress[];
}

export interface VibeTrendPoint {
  month: string;
  points: number;
}

export interface VibePointsSeries {
  type_code: string;
  points: number;
  trend: VibeTrendPoint[];
}

/** One Vibe in the Vibe balance view (MVP step 4, FR-015). */
export interface VibeBalanceEntry {
  vibe: DomainCode;
  /** This Vibe's share of the training impact in the range, 0–1; null when nothing was trained. */
  share: number | null;
  /** Completed workouts in the range that trained this Vibe. */
  sessions: number;
  /** Vibe level at the end of the range (ADR-061): from 0, no upper limit. */
  level: number;
  /** Level at the end of the range minus the level at its start. */
  level_change: number;
  /** ADR-041 form at the end of the range, 0–1; null when the Vibe was never trained. */
  form: number | null;
  last_trained_at: string | null;
}

export interface VibeBalancePayload extends RangeEcho {
  /** Completed workouts in the range that trained at least one Vibe. */
  sessions: number;
  /** In canonical Vibe order. No composite score: balance is read across the six. */
  vibes: VibeBalanceEntry[];
}

export interface VibePointsPayload {
  period_months: number;
  months: string[];
  overall: {
    points: number;
    trend: VibeTrendPoint[];
  };
  vibes: VibePointsSeries[];
}
