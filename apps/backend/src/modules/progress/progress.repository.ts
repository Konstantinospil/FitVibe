import { db } from "../../db/connection.js";
import type {
  ExerciseBreakdown,
  PersonalRecord,
  PlanProgress,
  ProgressTotals,
  TrendGroupBy,
  TrendPoint,
} from "./progress.types.js";

type TrendRow = {
  bucket_start: Date | string;
  sessions: number | string;
  volume: number | string;
};

type ExerciseAggregateRow = {
  type_code: string;
  sessions: number | string;
  total_reps: number | string;
  total_volume: number | string;
  total_duration_sec: number | string;
};

type PlanProgressRow = {
  id: string;
  name: string;
  progress_percent: number | string | null;
  session_count: number | string | null;
  completed_count: number | string | null;
  status: string;
  user_id: string;
  start_date: string | Date | null;
};

type SummaryRow = {
  sessions_completed: number | string | null;
  total_reps: number | string | null;
  total_volume: number | string | null;
  total_duration_sec: number | string | null;
};

type WeeklyAggregateRow = {
  week_start: Date | string;
  sessions: number | string;
  total_volume: number | string;
};

type VibePointsRow = {
  type_code: string;
  month_key: string;
  points: number | string;
};

type OverallPointsRow = {
  month_key: string;
  points: number | string;
};

function cutoffISO(periodDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - periodDays);
  return d.toISOString();
}

function cutoffWeekISO(periodDays: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - periodDays);
  const weekStart = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const diff = (weekStart.getUTCDay() + 6) % 7;
  weekStart.setUTCDate(weekStart.getUTCDate() - diff);
  return weekStart.toISOString();
}

function cutoffMonthISO(months: number): string {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  return start.toISOString();
}

/**
 * Totals of the completed workouts since the cutoff, from the base tables:
 * repetitions and volume of completed sets only (ADR-042), and workout time
 * from start to finish less the time paused. (The session_summary view holds
 * only volume and exercise counts.)
 */
export async function fetchSummary(userId: string, period: number): Promise<ProgressTotals> {
  const cutoff = cutoffISO(period);

  const result = await db.raw<{ rows: SummaryRow[] }>(
    `
    WITH done AS (
      SELECT
        s.id,
        GREATEST(
          0,
          EXTRACT(EPOCH FROM (s.completed_at - COALESCE(s.started_at, s.completed_at)))
            - COALESCE(s.paused_seconds, 0)
        ) AS duration_sec
      FROM sessions s
      WHERE s.owner_id = :userId
        AND s.status = 'completed'
        AND s.deleted_at IS NULL
        AND s.completed_at IS NOT NULL
        AND s.completed_at >= :cutoff
    ),
    performed AS (
      SELECT
        COALESCE(SUM(es.reps), 0) AS total_reps,
        COALESCE(SUM(COALESCE(es.reps, 0) * COALESCE(es.weight_kg, 0)), 0) AS total_volume
      FROM exercise_sets es
      JOIN session_exercises se ON se.id = es.session_exercise_id
      JOIN done ON done.id = se.session_id
      WHERE es.status = 'completed'
    )
    SELECT
      (SELECT COUNT(*) FROM done) AS sessions_completed,
      performed.total_reps,
      performed.total_volume,
      (SELECT COALESCE(SUM(duration_sec), 0) FROM done) AS total_duration_sec
    FROM performed
    `,
    { userId, cutoff },
  );
  const aggregates = result.rows[0];

  const sessionsCompleted = Number(aggregates?.sessions_completed ?? 0);
  const totalReps = Number(aggregates?.total_reps ?? 0);
  const totalVolume = Number(aggregates?.total_volume ?? 0);
  const totalDurationMin =
    Math.round((Number(aggregates?.total_duration_sec ?? 0) / 60) * 100) / 100;

  const avgVolumePerSession =
    sessionsCompleted > 0 ? Math.round((totalVolume / sessionsCompleted) * 100) / 100 : 0;

  return {
    period,
    sessions_completed: sessionsCompleted,
    total_reps: totalReps,
    total_volume: totalVolume,
    total_duration_min: totalDurationMin,
    avg_volume_per_session: avgVolumePerSession,
  };
}

export async function fetchTrends(
  userId: string,
  period: number,
  groupBy: TrendGroupBy,
): Promise<TrendPoint[]> {
  if (groupBy === "week") {
    const cutoffWeek = cutoffWeekISO(period);
    const rows = (await db("weekly_aggregates as wa")
      .where("wa.owner_id", userId)
      .andWhere("wa.week_start", ">=", cutoffWeek)
      .orderBy("wa.week_start", "asc")
      .select("wa.week_start", "wa.sessions", "wa.total_volume")) as WeeklyAggregateRow[];

    return rows.map((row) => ({
      date: new Date(row.week_start).toISOString(),
      sessions: Number(row.sessions),
      volume: Number(row.total_volume),
    }));
  }

  const cutoff = cutoffISO(period);
  const rows = (await db("session_summary as ss")
    .where({ "ss.owner_id": userId, "ss.status": "completed" })
    .whereNotNull("ss.completed_at")
    .andWhere("ss.completed_at", ">=", cutoff)
    .groupByRaw("date_trunc('day', ss.completed_at)")
    .select(
      db.raw("date_trunc('day', ss.completed_at) as bucket_start"),
      db.raw("COUNT(*) as sessions"),
      db.raw("COALESCE(SUM(ss.total_volume), 0) as volume"),
    )
    .orderBy("bucket_start", "asc")) as TrendRow[];

  return rows.map((row) => ({
    date: new Date(row.bucket_start).toISOString(),
    sessions: Number(row.sessions),
    volume: Number(row.volume),
  }));
}

export async function fetchExerciseBreakdown(
  userId: string,
  period: number,
): Promise<ExerciseBreakdown[]> {
  const cutoff = cutoffISO(period);

  const rows = (await db("exercise_sets as s")
    .join("session_exercises as se", "se.id", "s.session_exercise_id")
    .join("sessions as sess", "sess.id", "se.session_id")
    .join("exercises as e", "e.id", "se.exercise_id")
    // Only performed work counts (ADR-042): a skipped set adds no session to its type.
    .where({ "sess.owner_id": userId, "sess.status": "completed", "s.status": "completed" })
    .andWhere("sess.completed_at", ">=", cutoff)
    .groupBy("e.type_code")
    .select(
      "e.type_code",
      db.raw("COUNT(DISTINCT sess.id) as sessions"),
      db.raw("COALESCE(SUM(s.reps),0) as total_reps"),
      db.raw("COALESCE(SUM(COALESCE(s.reps,0) * COALESCE(s.weight_kg,0)),0) as total_volume"),
      db.raw("COALESCE(SUM(COALESCE(s.duration_sec,0)),0) as total_duration_sec"),
    )
    .orderBy("e.type_code", "asc")) as ExerciseAggregateRow[];

  return rows.map((row) => ({
    type_code: row.type_code,
    sessions: Number(row.sessions),
    total_reps: Number(row.total_reps),
    total_volume: Number(row.total_volume),
    total_duration_min: Math.round((Number(row.total_duration_sec) / 60) * 100) / 100,
  }));
}

export async function fetchPlansProgress(userId: string): Promise<PlanProgress[]> {
  const rows = await db<PlanProgressRow>("plans")
    .select<PlanProgressRow[]>([
      "id",
      "name",
      "progress_percent",
      "session_count",
      "completed_count",
    ])
    .where({ user_id: userId })
    .andWhereNot("status", "archived")
    .orderBy("start_date", "desc");

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    progress_percent: Number(row.progress_percent ?? 0),
    session_count: Number(row.session_count ?? 0),
    completed_count: Number(row.completed_count ?? 0),
  }));
}

export async function fetchVibePointsTrends(
  userId: string,
  months: number,
): Promise<{ vibeRows: VibePointsRow[]; overallRows: OverallPointsRow[] }> {
  const cutoff = cutoffMonthISO(months);

  const vibeRows = (await db("vibe_level_changes as vlc")
    .where({
      "vlc.user_id": userId,
      "vlc.change_reason": "session_completed",
    })
    .whereNotNull("vlc.points_awarded")
    .andWhere("vlc.created_at", ">=", cutoff)
    .groupBy("vlc.domain_code", db.raw("to_char(date_trunc('month', vlc.created_at), 'YYYY-MM')"))
    .select(
      "vlc.domain_code as type_code",
      db.raw("to_char(date_trunc('month', vlc.created_at), 'YYYY-MM') as month_key"),
      db.raw("SUM(COALESCE(vlc.points_awarded, 0)) as points"),
    )
    .orderBy("month_key", "asc")) as VibePointsRow[];

  const overallRows = (await db("vibe_level_changes as vlc")
    .where({
      "vlc.user_id": userId,
      "vlc.change_reason": "session_completed",
    })
    .whereNotNull("vlc.points_awarded")
    .andWhere("vlc.created_at", ">=", cutoff)
    .groupBy(db.raw("to_char(date_trunc('month', vlc.created_at), 'YYYY-MM')"))
    .select(
      db.raw("to_char(date_trunc('month', vlc.created_at), 'YYYY-MM') as month_key"),
      db.raw("SUM(COALESCE(vlc.points_awarded, 0)) as points"),
    )
    .orderBy("month_key", "asc")) as OverallPointsRow[];

  return { vibeRows, overallRows };
}

/** How many exercises the personal records list returns, most recently improved first. */
export const PERSONAL_RECORDS_LIMIT = 10;

type PersonalRecordRow = {
  exercise_id: string | null;
  exercise_name: string | null;
  heaviest_weight_kg: number | string | null;
  heaviest_reps: number | string | null;
  heaviest_at: Date | string | null;
  most_reps: number | string | null;
  most_reps_weight_kg: number | string | null;
  most_reps_at: Date | string | null;
};

const toNumberOrNull = (value: number | string | null): number | null =>
  value === null ? null : Number(value);

const toIso = (value: Date | string): string => new Date(value).toISOString();

/**
 * All-time personal records per exercise, from completed sets of completed
 * workouts only (ADR-042). An exercise is the catalogue exercise, or its name
 * when it was typed in. A record dates from the first workout that reached it.
 */
export async function fetchPersonalRecords(
  userId: string,
  limit: number = PERSONAL_RECORDS_LIMIT,
): Promise<PersonalRecord[]> {
  const result = await db.raw<{ rows: PersonalRecordRow[] }>(
    `
    WITH done AS (
      SELECT
        COALESCE(se.exercise_id::text, 'name:' || lower(se.exercise_name)) AS exercise_key,
        se.exercise_id,
        COALESCE(se.exercise_name, e.name) AS exercise_name,
        es.reps,
        es.weight_kg,
        sess.completed_at
      FROM exercise_sets es
      JOIN session_exercises se ON se.id = es.session_exercise_id
      JOIN sessions sess ON sess.id = se.session_id
      LEFT JOIN exercises e ON e.id = se.exercise_id
      WHERE sess.owner_id = :userId
        AND sess.status = 'completed'
        AND sess.deleted_at IS NULL
        AND sess.completed_at IS NOT NULL
        AND es.status = 'completed'
        AND (se.exercise_id IS NOT NULL OR se.exercise_name IS NOT NULL)
    ),
    heaviest AS (
      SELECT DISTINCT ON (exercise_key)
        exercise_key, exercise_id, exercise_name, weight_kg, reps, completed_at
      FROM done
      WHERE weight_kg > 0
      ORDER BY exercise_key, weight_kg DESC, reps DESC NULLS LAST, completed_at ASC
    ),
    most_reps AS (
      SELECT DISTINCT ON (exercise_key)
        exercise_key, exercise_id, exercise_name, reps, weight_kg, completed_at
      FROM done
      WHERE reps > 0
      ORDER BY exercise_key, reps DESC, weight_kg DESC NULLS LAST, completed_at ASC
    )
    SELECT
      COALESCE(h.exercise_id, r.exercise_id) AS exercise_id,
      COALESCE(h.exercise_name, r.exercise_name) AS exercise_name,
      h.weight_kg AS heaviest_weight_kg,
      h.reps AS heaviest_reps,
      h.completed_at AS heaviest_at,
      r.reps AS most_reps,
      r.weight_kg AS most_reps_weight_kg,
      r.completed_at AS most_reps_at
    FROM heaviest h
    FULL OUTER JOIN most_reps r ON r.exercise_key = h.exercise_key
    ORDER BY GREATEST(h.completed_at, r.completed_at) DESC, exercise_name ASC
    LIMIT :limit
    `,
    { userId, limit },
  );

  return result.rows.map((row) => ({
    exercise_id: row.exercise_id,
    exercise_name: row.exercise_name,
    heaviest:
      row.heaviest_weight_kg !== null && row.heaviest_at !== null
        ? {
            weight_kg: Number(row.heaviest_weight_kg),
            reps: toNumberOrNull(row.heaviest_reps),
            achieved_at: toIso(row.heaviest_at),
          }
        : null,
    most_reps:
      row.most_reps !== null && row.most_reps_at !== null
        ? {
            reps: Number(row.most_reps),
            weight_kg: toNumberOrNull(row.most_reps_weight_kg),
            achieved_at: toIso(row.most_reps_at),
          }
        : null,
  }));
}
