import { insertAudit } from "../common/audit.util.js";
import type {
  ExercisesPayload,
  PersonalRecordsPayload,
  PlanProgress,
  ProgressReport,
  ProgressSummary,
  TrendGroupBy,
  TrendsPayload,
  VibeBalancePayload,
  VibePointsPayload,
} from "./progress.types.js";
import {
  fetchExerciseBreakdown,
  fetchPersonalRecords,
  fetchPlansProgress,
  fetchSummary,
  fetchTrends,
  fetchVibePointsTrends,
} from "./progress.repository.js";
import { calculateCurrentStreak } from "../points/streaks.service.js";
import { ensureGamificationProjectionFresh } from "../points/gamification-projection.service.js";
import { listActiveVibeLedger } from "../points/vibe-level.repository.js";
import { VIBE_DOMAIN_CODES } from "../points/vibe-level.constants.js";
import { capabilitiesFromLedger, levelAt, trainingEvents } from "../points/vibe-state.service.js";
import { describeRange, type ProgressRange, type ProgressScope } from "./progress.range.js";

/*
 * Analytics are read straight from the database. Every session write refreshes
 * the summary views before it returns, so a cache here would only show the
 * totals from before a workout for a while after it (FR-007: analytics update
 * when new data is available), and a per-process cache can't be cleared on
 * every instance anyway.
 */

/**
 * Days in a row, up to today, with at least one completed workout. Today is
 * not over, so a streak that ran until yesterday is still current: it breaks
 * only once a whole day passes without a workout.
 */
export async function currentStreakDays(userId: string, now: Date = new Date()): Promise<number> {
  const today = await calculateCurrentStreak(userId, now);
  if (today > 0) {
    return today;
  }
  const endOfYesterday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 1,
  );
  return calculateCurrentStreak(userId, endOfYesterday);
}

/**
 * On screen, the athlete sees all their own workouts, private ones included;
 * only exports leave private workouts out unless asked (FR-007).
 */
const ownView = (range: ProgressRange): ProgressScope => ({ range, includePrivate: true });

export async function getSummary(userId: string, range: ProgressRange): Promise<ProgressSummary> {
  const [totals, streak] = await Promise.all([
    fetchSummary(userId, ownView(range)),
    currentStreakDays(userId),
  ]);
  const echo = describeRange(range);
  const res: ProgressSummary = { ...echo, ...totals, current_streak_days: streak };
  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "summary",
    entityId: userId,
    metadata: echo,
  });
  return res;
}

export async function getTrends(
  userId: string,
  range: ProgressRange,
  groupBy: TrendGroupBy,
): Promise<TrendsPayload> {
  const data = await fetchTrends(userId, ownView(range), groupBy);
  const echo = describeRange(range);
  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "trends",
    entityId: userId,
    metadata: { ...echo, groupBy },
  });
  return { ...echo, group_by: groupBy, data };
}

export async function getExerciseBreakdown(
  userId: string,
  range: ProgressRange,
): Promise<ExercisesPayload> {
  const data = await fetchExerciseBreakdown(userId, ownView(range));
  const echo = describeRange(range);
  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "exercises_breakdown",
    entityId: userId,
    metadata: echo,
  });
  return { ...echo, data };
}

export async function getPlans(userId: string): Promise<PlanProgress[]> {
  const data = await fetchPlansProgress(userId);
  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "plans",
    entityId: userId,
  });
  return data;
}

export async function getPersonalRecords(userId: string): Promise<PersonalRecordsPayload> {
  const data = await fetchPersonalRecords(userId);
  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "personal_records",
    entityId: userId,
  });
  return { data };
}

function formatMonthKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = `${date.getUTCMonth() + 1}`.padStart(2, "0");
  return `${year}-${month}`;
}

function buildMonthSeries(months: number): string[] {
  const now = new Date();
  return Array.from({ length: months }, (_, index) => {
    const monthIndex = now.getUTCMonth() - (months - 1 - index);
    const date = new Date(Date.UTC(now.getUTCFullYear(), monthIndex, 1));
    return formatMonthKey(date);
  });
}

export async function getVibePoints(userId: string, months: number): Promise<VibePointsPayload> {
  const { vibeRows, overallRows } = await fetchVibePointsTrends(userId, months);
  const monthSeries = buildMonthSeries(months);
  const monthIndex = new Map(monthSeries.map((month, index) => [month, index]));

  const overallTrend = Array.from({ length: months }, () => 0);
  overallRows.forEach((row) => {
    const index = monthIndex.get(row.month_key);
    if (index !== undefined) {
      overallTrend[index] = Number(row.points ?? 0);
    }
  });

  const vibeMap = new Map<string, number[]>();
  vibeRows.forEach((row) => {
    const index = monthIndex.get(row.month_key);
    if (index === undefined) {
      return;
    }
    const current = vibeMap.get(row.type_code) ?? Array.from({ length: months }, () => 0);
    current[index] = Number(row.points ?? 0);
    vibeMap.set(row.type_code, current);
  });

  const vibes = Array.from(vibeMap.entries()).map(([type_code, trend]) => ({
    type_code,
    trend: monthSeries.map((month, index) => ({
      month,
      points: trend[index] ?? 0,
    })),
    points: trend.reduce((sum, value) => sum + value, 0),
  }));

  const overall = {
    trend: monthSeries.map((month, index) => ({
      month,
      points: overallTrend[index] ?? 0,
    })),
    points: overallTrend.reduce((sum, value) => sum + value, 0),
  };

  const result: VibePointsPayload = {
    period_months: months,
    months: monthSeries,
    overall,
    vibes,
  };

  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "vibe_points",
    entityId: userId,
    metadata: { months },
  });

  return result;
}

/**
 * Vibe balance (MVP step 4, FR-015): how the range's training impact spread
 * across the six Vibes, next to each Vibe's level, its change over the range and
 * its ADR-041 form at the end. Deliberately no composite score. Private
 * workouts count: this is the athlete's own view.
 */
export async function getVibeBalance(
  userId: string,
  range: ProgressRange,
): Promise<VibeBalancePayload> {
  await ensureGamificationProjectionFresh(userId);
  const ledger = await listActiveVibeLedger(userId, range.to);
  const capabilities = capabilitiesFromLedger(ledger, range.to);
  const inRange = trainingEvents(ledger).filter((event) => event.at >= range.from);

  const impactByVibe = new Map(VIBE_DOMAIN_CODES.map((vibe) => [vibe, 0]));
  const sessionsByVibe = new Map(VIBE_DOMAIN_CODES.map((vibe) => [vibe, 0]));
  const sessionIds = new Set<string>();
  for (const event of inRange) {
    impactByVibe.set(event.domain, (impactByVibe.get(event.domain) ?? 0) + event.impact);
    sessionsByVibe.set(event.domain, (sessionsByVibe.get(event.domain) ?? 0) + 1);
    if (event.sessionId) {
      sessionIds.add(event.sessionId);
    }
  }
  const totalImpact = [...impactByVibe.values()].reduce((sum, value) => sum + value, 0);

  const result: VibeBalancePayload = {
    ...describeRange(range),
    sessions: sessionIds.size,
    vibes: VIBE_DOMAIN_CODES.map((vibe) => {
      const level = levelAt(ledger, vibe, range.to);
      const capability = capabilities.get(vibe);
      return {
        vibe,
        share: totalImpact > 0 ? (impactByVibe.get(vibe) ?? 0) / totalImpact : null,
        sessions: sessionsByVibe.get(vibe) ?? 0,
        level,
        level_change: level - levelAt(ledger, vibe, range.from),
        form: capability?.form ?? null,
        last_trained_at: capability?.lastTrainedAt ?? null,
      };
    }),
  };

  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "vibe_balance",
    entityId: userId,
    metadata: describeRange(range),
  });

  return result;
}

function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let str: string;
  if (typeof value === "string") {
    str = value;
  } else if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    str = value.toString();
  } else if (value instanceof Date) {
    str = value.toISOString();
  } else {
    str = JSON.stringify(value);
  }

  // A spreadsheet runs a cell starting with = + - @ (or a tab or return) as a
  // formula; a leading apostrophe keeps it text (OWASP CSV injection). Numbers
  // are written as they are, so a negative value stays a number.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** RFC 4180 line ending; FR-007 asks for CRLF-normalised UTF-8. */
export const CSV_LINE_ENDING = "\r\n";

export async function buildProgressReport(
  userId: string,
  scope: ProgressScope,
  groupBy: TrendGroupBy,
): Promise<ProgressReport> {
  const [summary, trends, exercises, plans] = await Promise.all([
    fetchSummary(userId, scope),
    fetchTrends(userId, scope, groupBy),
    fetchExerciseBreakdown(userId, scope),
    fetchPlansProgress(userId),
  ]);

  const echo = describeRange(scope.range);
  const report: ProgressReport = {
    generated_at: new Date().toISOString(),
    ...echo,
    group_by: groupBy,
    include_private: scope.includePrivate,
    summary,
    trends,
    exercises,
    plans,
  };

  await insertAudit({
    actorUserId: userId,
    entityType: "progress",
    action: "export_report",
    entityId: userId,
    metadata: { ...echo, groupBy, includePrivate: scope.includePrivate },
  });

  return report;
}

export function renderProgressReportCsv(report: ProgressReport): string {
  const lines: string[] = [];
  lines.push("section,metric,value");
  lines.push(`range,from,${escapeCsvValue(report.from)}`);
  lines.push(`range,to,${escapeCsvValue(report.to)}`);
  lines.push(`range,days,${escapeCsvValue(report.period)}`);
  lines.push(`range,group_by,${escapeCsvValue(report.group_by)}`);
  lines.push(`range,include_private,${escapeCsvValue(report.include_private)}`);
  lines.push("");
  const summary = report.summary;
  lines.push(`summary,sessions_completed,${escapeCsvValue(summary.sessions_completed)}`);
  lines.push(`summary,total_reps,${escapeCsvValue(summary.total_reps)}`);
  lines.push(`summary,total_volume,${escapeCsvValue(summary.total_volume)}`);
  lines.push(`summary,total_duration_min,${escapeCsvValue(summary.total_duration_min)}`);
  lines.push(`summary,avg_volume_per_session,${escapeCsvValue(summary.avg_volume_per_session)}`);
  lines.push("");

  lines.push("trends,date,sessions,volume");
  for (const trend of report.trends) {
    lines.push(
      `trends,${escapeCsvValue(trend.date)},${escapeCsvValue(trend.sessions)},${escapeCsvValue(trend.volume)}`,
    );
  }
  lines.push("");

  lines.push("exercises,type_code,sessions,total_reps,total_volume,total_duration_min");
  for (const exercise of report.exercises) {
    lines.push(
      `exercises,${escapeCsvValue(exercise.type_code)},${escapeCsvValue(exercise.sessions)},${escapeCsvValue(exercise.total_reps)},${escapeCsvValue(exercise.total_volume)},${escapeCsvValue(exercise.total_duration_min)}`,
    );
  }
  lines.push("");

  lines.push("plans,id,name,progress_percent,session_count,completed_count");
  for (const plan of report.plans) {
    lines.push(
      `plans,${escapeCsvValue(plan.id)},${escapeCsvValue(plan.name)},${escapeCsvValue(plan.progress_percent)},${escapeCsvValue(plan.session_count)},${escapeCsvValue(plan.completed_count)}`,
    );
  }

  return lines.join(CSV_LINE_ENDING) + CSV_LINE_ENDING;
}
