import { db } from "../../db/connection.js";
import { SECONDS_PER_MINUTE } from "../../utils/units.js";
import type { ProgressScope } from "./progress.range.js";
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

type VibePointsRow = {
  type_code: string;
  month_key: string;
  points: number | string;
};

type OverallPointsRow = {
  month_key: string;
  points: number | string;
};

function cutoffMonthISO(months: number): string {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  return start.toISOString();
}

/**
 * The athlete's completed workouts in scope, as the CTE `done` (id, completed_at,
 * duration_sec). Every range figure starts here, so the summary, the trend and
 * the breakdown always count the same workouts. Workout time runs from start to
 * finish less the time paused.
 */
const DONE_IN_SCOPE = `
  done AS (
    SELECT
      s.id,
      s.completed_at,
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
      AND s.completed_at >= :from
      AND s.completed_at <= :to
      AND (CAST(:includePrivate AS boolean) OR s.visibility <> 'private')
  )`;

/** Bindings for DONE_IN_SCOPE. */
const scopeBindings = (userId: string, scope: ProgressScope) => ({
  userId,
  from: scope.range.from.toISOString(),
  to: scope.range.to.toISOString(),
  includePrivate: scope.includePrivate,
});

/** Minutes and averages are reported to two decimal places. */
const REPORT_DECIMALS = 2;
const roundTo = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const toMinutes = (seconds: number | string | null | undefined) =>
  roundTo(Number(seconds ?? 0) / SECONDS_PER_MINUTE, REPORT_DECIMALS);

/**
 * Totals of the completed workouts in scope: repetitions and volume of
 * completed sets only (ADR-042), workout time, and volume per workout.
 */
export async function fetchSummary(userId: string, scope: ProgressScope): Promise<ProgressTotals> {
  const result = await db.raw<{ rows: SummaryRow[] }>(
    `
    WITH ${DONE_IN_SCOPE},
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
    scopeBindings(userId, scope),
  );
  const aggregates = result.rows[0];

  const sessionsCompleted = Number(aggregates?.sessions_completed ?? 0);
  const totalVolume = Number(aggregates?.total_volume ?? 0);

  return {
    sessions_completed: sessionsCompleted,
    total_reps: Number(aggregates?.total_reps ?? 0),
    total_volume: totalVolume,
    total_duration_min: toMinutes(aggregates?.total_duration_sec),
    avg_volume_per_session:
      sessionsCompleted > 0 ? roundTo(totalVolume / sessionsCompleted, REPORT_DECIMALS) : 0,
  };
}

/**
 * Workouts and volume per day, week (from Monday) or month in scope, oldest
 * first. Buckets are UTC; days without workouts are left out.
 */
export async function fetchTrends(
  userId: string,
  scope: ProgressScope,
  groupBy: TrendGroupBy,
): Promise<TrendPoint[]> {
  const result = await db.raw<{ rows: TrendRow[] }>(
    `
    WITH ${DONE_IN_SCOPE},
    volume AS (
      SELECT se.session_id, SUM(COALESCE(es.reps, 0) * COALESCE(es.weight_kg, 0)) AS volume
      FROM exercise_sets es
      JOIN session_exercises se ON se.id = es.session_exercise_id
      JOIN done ON done.id = se.session_id
      WHERE es.status = 'completed'
      GROUP BY se.session_id
    )
    SELECT
      date_trunc(:unit, done.completed_at, 'UTC') AS bucket_start,
      COUNT(*) AS sessions,
      COALESCE(SUM(volume.volume), 0) AS volume
    FROM done
    LEFT JOIN volume ON volume.session_id = done.id
    GROUP BY bucket_start
    ORDER BY bucket_start ASC
    `,
    { ...scopeBindings(userId, scope), unit: groupBy },
  );

  return result.rows.map((row) => ({
    date: new Date(row.bucket_start).toISOString(),
    sessions: Number(row.sessions),
    volume: Number(row.volume),
  }));
}

/** Completed work in scope per main Vibe (catalogue exercises only). */
export async function fetchExerciseBreakdown(
  userId: string,
  scope: ProgressScope,
): Promise<ExerciseBreakdown[]> {
  const result = await db.raw<{ rows: ExerciseAggregateRow[] }>(
    `
    WITH ${DONE_IN_SCOPE}
    SELECT
      e.main_vibe AS type_code,
      COUNT(DISTINCT done.id) AS sessions,
      COALESCE(SUM(es.reps), 0) AS total_reps,
      COALESCE(SUM(COALESCE(es.reps, 0) * COALESCE(es.weight_kg, 0)), 0) AS total_volume,
      COALESCE(SUM(COALESCE(es.duration_sec, 0)), 0) AS total_duration_sec
    FROM exercise_sets es
    JOIN session_exercises se ON se.id = es.session_exercise_id
    JOIN done ON done.id = se.session_id
    JOIN exercises e ON e.id = se.exercise_id
    -- Only performed work counts (ADR-042): a skipped set adds no session to its type.
    WHERE es.status = 'completed'
    GROUP BY e.main_vibe
    ORDER BY e.main_vibe ASC
    `,
    scopeBindings(userId, scope),
  );

  return result.rows.map((row) => ({
    type_code: row.type_code,
    sessions: Number(row.sessions),
    total_reps: Number(row.total_reps),
    total_volume: Number(row.total_volume),
    total_duration_min: toMinutes(row.total_duration_sec),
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

  // Active rows only, dated by the session: a gamification rebuild supersedes
  // every row and re-inserts the replayed ones with a new created_at, so
  // counting all rows by created_at double-counted points into the rebuild month.
  const sessionMonth = "to_char(date_trunc('month', s.completed_at), 'YYYY-MM')";
  const activeSessionPoints = () =>
    db("vibe_level_changes as vlc")
      .join("sessions as s", "s.id", "vlc.session_id")
      .where({
        "vlc.user_id": userId,
        "vlc.change_reason": "session_completed",
        "vlc.is_active": true,
      })
      .whereNotNull("vlc.points_awarded")
      .andWhere("s.completed_at", ">=", cutoff);

  const vibeRows = (await activeSessionPoints()
    .groupBy("vlc.domain_code", db.raw(sessionMonth))
    .select(
      "vlc.domain_code as type_code",
      db.raw(`${sessionMonth} as month_key`),
      db.raw("SUM(COALESCE(vlc.points_awarded, 0)) as points"),
    )
    .orderBy("month_key", "asc")) as VibePointsRow[];

  const overallRows = (await activeSessionPoints()
    .groupBy(db.raw(sessionMonth))
    .select(
      db.raw(`${sessionMonth} as month_key`),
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
