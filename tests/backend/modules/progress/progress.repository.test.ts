import { db } from "../../../../apps/backend/src/db/connection.js";
import * as progressRepository from "../../../../apps/backend/src/modules/progress/progress.repository.js";

// Mock db
const queryBuilders: Record<string, any> = {};

function createMockQueryBuilder(defaultValue: unknown = null) {
  const builder = Object.assign(Promise.resolve(defaultValue), {
    where: jest.fn().mockReturnThis(),
    whereNotNull: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    join: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(null),
    groupBy: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    raw: jest.fn().mockReturnValue({}),
  });
  (builder as any).raw = jest.fn().mockReturnValue({});
  return builder;
}

jest.mock("../../../../apps/backend/src/db/connection.js", () => {
  const mockDbFunction = jest.fn((table: string) => {
    if (!queryBuilders[table]) {
      queryBuilders[table] = createMockQueryBuilder();
    }
    return queryBuilders[table];
  }) as jest.Mock & {
    raw: jest.Mock;
  };

  mockDbFunction.raw = jest.fn().mockReturnValue({});

  return {
    db: mockDbFunction,
  };
});

describe("Progress Repository", () => {
  const userId = "user-123";

  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(queryBuilders).forEach((key) => delete queryBuilders[key]);
  });

  const scope = (includePrivate: boolean) => ({
    range: {
      from: new Date("2026-10-30T12:00:00.000Z"),
      to: new Date("2026-11-29T12:00:00.000Z"),
      days: 30,
    },
    includePrivate,
  });
  const raw = () => (db as unknown as { raw: jest.Mock }).raw;
  const lastRawCall = () => raw().mock.calls[raw().mock.calls.length - 1] as [string, object];

  describe("fetchSummary", () => {
    it("totals the completed sets of the completed workouts in scope", async () => {
      raw().mockResolvedValueOnce({
        rows: [
          {
            sessions_completed: "10",
            total_reps: "100",
            total_volume: "5000",
            total_duration_sec: "3600",
          },
        ],
      });

      const result = await progressRepository.fetchSummary(userId, scope(true));

      expect(result).toEqual({
        sessions_completed: 10,
        total_reps: 100,
        total_volume: 5000,
        total_duration_min: 60,
        avg_volume_per_session: 500,
      });
      // Only completed sets of the owner's completed workouts count (ADR-042).
      const [sql, bindings] = lastRawCall();
      expect(sql).toContain("es.status = 'completed'");
      expect(sql).toContain("s.status = 'completed'");
      expect(sql).toContain("s.completed_at <= :to");
      expect(bindings).toEqual({
        userId,
        from: "2026-10-30T12:00:00.000Z",
        to: "2026-11-29T12:00:00.000Z",
        includePrivate: true,
      });
    });

    it("passes the privacy choice to the query that leaves private workouts out", async () => {
      raw().mockResolvedValueOnce({ rows: [] });

      const result = await progressRepository.fetchSummary(userId, scope(false));

      expect(result.sessions_completed).toBe(0);
      const [sql, bindings] = lastRawCall();
      expect(sql).toContain("s.visibility <> 'private'");
      expect(bindings).toMatchObject({ includePrivate: false });
    });
  });

  describe("fetchPersonalRecords", () => {
    it("maps each exercise's records and dates, leaving a missing record empty", async () => {
      const raw = (db as unknown as { raw: jest.Mock }).raw;
      raw.mockResolvedValueOnce({
        rows: [
          {
            exercise_id: "ex-1",
            exercise_name: "Back Squat",
            heaviest_weight_kg: "102.5",
            heaviest_reps: 3,
            heaviest_at: new Date("2026-11-20T08:30:00.000Z"),
            most_reps: 12,
            most_reps_weight_kg: "60",
            most_reps_at: "2026-11-18T08:30:00.000Z",
          },
          {
            exercise_id: null,
            exercise_name: "Pull-up",
            heaviest_weight_kg: null,
            heaviest_reps: null,
            heaviest_at: null,
            most_reps: 15,
            most_reps_weight_kg: null,
            most_reps_at: "2026-11-21T07:00:00.000Z",
          },
        ],
      });

      const result = await progressRepository.fetchPersonalRecords(userId);

      expect(result).toEqual([
        {
          exercise_id: "ex-1",
          exercise_name: "Back Squat",
          heaviest: { weight_kg: 102.5, reps: 3, achieved_at: "2026-11-20T08:30:00.000Z" },
          most_reps: { reps: 12, weight_kg: 60, achieved_at: "2026-11-18T08:30:00.000Z" },
        },
        {
          exercise_id: null,
          exercise_name: "Pull-up",
          heaviest: null,
          most_reps: { reps: 15, weight_kg: null, achieved_at: "2026-11-21T07:00:00.000Z" },
        },
      ]);
      const [sql, bindings] = raw.mock.calls[raw.mock.calls.length - 1];
      expect(sql).toContain("es.status = 'completed'");
      expect(bindings).toEqual({ userId, limit: progressRepository.PERSONAL_RECORDS_LIMIT });
    });
  });

  describe("fetchTrends", () => {
    it.each(["day", "week", "month"] as const)("buckets by %s in UTC", async (groupBy) => {
      raw().mockResolvedValueOnce({
        rows: [
          { bucket_start: new Date("2026-11-01T00:00:00.000Z"), sessions: "5", volume: "2500" },
        ],
      });

      const result = await progressRepository.fetchTrends(userId, scope(true), groupBy);

      expect(result).toEqual([{ date: "2026-11-01T00:00:00.000Z", sessions: 5, volume: 2500 }]);
      const [sql, bindings] = lastRawCall();
      expect(sql).toContain("date_trunc(:unit, done.completed_at, 'UTC')");
      expect(bindings).toMatchObject({ unit: groupBy, userId });
    });
  });

  describe("fetchExerciseBreakdown", () => {
    it("sums completed work per exercise type in scope", async () => {
      raw().mockResolvedValueOnce({
        rows: [
          {
            type_code: "strength",
            sessions: "5",
            total_reps: "50",
            total_volume: "2500",
            total_duration_sec: "1800",
          },
        ],
      });

      const result = await progressRepository.fetchExerciseBreakdown(userId, scope(false));

      expect(result).toEqual([
        {
          type_code: "strength",
          sessions: 5,
          total_reps: 50,
          total_volume: 2500,
          total_duration_min: 30,
        },
      ]);
      expect(lastRawCall()[1]).toMatchObject({ includePrivate: false });
    });
  });

  describe("fetchVibePointsTrends", () => {
    it("reads canonical v2 domain points instead of splitting session points by exercise", async () => {
      const vibeRows = [
        { type_code: "strength", month_key: "2026-09", points: "35" },
        { type_code: "regeneration", month_key: "2026-09", points: "20" },
      ];
      const overallRows = [{ month_key: "2026-09", points: "55" }];

      const dbModule = await import("../../../../apps/backend/src/db/connection.js");
      const dbFn = dbModule.db as jest.Mock;
      dbFn("vibe_level_changes as vlc");
      const builder = queryBuilders["vibe_level_changes as vlc"];
      builder.orderBy = jest
        .fn()
        .mockResolvedValueOnce(vibeRows)
        .mockResolvedValueOnce(overallRows);

      const result = await progressRepository.fetchVibePointsTrends(userId, 3);

      expect(dbFn).toHaveBeenCalledWith("vibe_level_changes as vlc");
      expect(builder.where).toHaveBeenCalledWith({
        "vlc.user_id": userId,
        "vlc.change_reason": "session_completed",
        "vlc.is_active": true,
      });
      expect(builder.whereNotNull).toHaveBeenCalledWith("vlc.points_awarded");
      expect(result).toEqual({ vibeRows, overallRows });
    });

    it("counts only active rows and dates them by the session, not the row", async () => {
      // A gamification rebuild supersedes every row and re-inserts the replayed
      // ones, so superseded rows and row timestamps would double-count points.
      const dbModule = await import("../../../../apps/backend/src/db/connection.js");
      const dbFn = dbModule.db as jest.Mock;
      dbFn("vibe_level_changes as vlc");
      const builder = queryBuilders["vibe_level_changes as vlc"];
      builder.orderBy = jest.fn().mockResolvedValue([]);

      await progressRepository.fetchVibePointsTrends(userId, 3);

      expect(builder.join).toHaveBeenCalledWith("sessions as s", "s.id", "vlc.session_id");
      expect(builder.andWhere).toHaveBeenCalledWith("s.completed_at", ">=", expect.any(String));
      const rawSql = (dbModule.db as unknown as { raw: jest.Mock }).raw.mock.calls.map(
        ([sql]) => sql as string,
      );
      expect(rawSql.some((sql) => sql.includes("s.completed_at"))).toBe(true);
      expect(rawSql.some((sql) => sql.includes("vlc.created_at"))).toBe(false);
    });
  });
});
