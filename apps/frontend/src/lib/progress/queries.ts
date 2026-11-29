import type { ProgressPeriod, ProgressRangeQuery, TrendGroupBy } from "../../services/progressApi";

/** Query keys for progress data; everything under `progressQueryKeys.all` is Insights data. */
export const progressQueryKeys = {
  all: ["progress"] as const,
  summary: (range: ProgressRangeQuery) => ["progress", "summary", range] as const,
  trends: (range: ProgressRangeQuery, groupBy: TrendGroupBy) =>
    ["progress", "trends", range, groupBy] as const,
  records: () => ["progress", "records"] as const,
  points: () => ["progress", "points"] as const,
  vibeBalance: (range: ProgressRangeQuery) => ["progress", "vibe-balance", range] as const,
};

/** What Insights shows first: the last 30 days, day by day. */
export const INSIGHTS_DEFAULT_PERIOD: ProgressPeriod = 30;
export const INSIGHTS_DEFAULT_RANGE: ProgressRangeQuery = { period: INSIGHTS_DEFAULT_PERIOD };
export const INSIGHTS_DEFAULT_GROUPING: TrendGroupBy = "day";
