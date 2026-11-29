import type { ProgressPeriod, TrendGroupBy } from "../../services/progressApi";

/** Query keys for progress data; everything under `progressQueryKeys.all` is Insights data. */
export const progressQueryKeys = {
  all: ["progress"] as const,
  summary: (period: ProgressPeriod) => ["progress", "summary", period] as const,
  trends: (period: ProgressPeriod, groupBy: TrendGroupBy) =>
    ["progress", "trends", period, groupBy] as const,
  records: () => ["progress", "records"] as const,
  points: () => ["progress", "points"] as const,
};

/** What Insights shows first: the last 30 days, day by day. */
export const INSIGHTS_DEFAULT_PERIOD: ProgressPeriod = 30;
export const INSIGHTS_DEFAULT_GROUPING: TrendGroupBy = "day";
