import * as progressService from "../../../../apps/backend/src/modules/progress/progress.service.js";
import * as progressRepository from "../../../../apps/backend/src/modules/progress/progress.repository.js";
import { calculateCurrentStreak } from "../../../../apps/backend/src/modules/points/streaks.service.js";
import type { ProgressRange } from "../../../../apps/backend/src/modules/progress/progress.range.js";
import type {
  ProgressTotals,
  ProgressSummary,
  PlanProgress,
  ProgressReport,
  TrendPoint,
  ExerciseBreakdown,
} from "../../../../apps/backend/src/modules/progress/progress.types.js";

// Mock dependencies
jest.mock("../../../../apps/backend/src/modules/progress/progress.repository.js");
jest.mock("../../../../apps/backend/src/modules/points/streaks.service.js", () => ({
  calculateCurrentStreak: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn().mockResolvedValue(undefined),
}));

const mockProgressRepo = jest.mocked(progressRepository);
const mockStreak = jest.mocked(calculateCurrentStreak);

/** The last 30 days up to a fixed moment. */
const range: ProgressRange = {
  from: new Date("2026-10-30T12:00:00.000Z"),
  to: new Date("2026-11-29T12:00:00.000Z"),
  days: 30,
};
const echo = {
  period: 30,
  from: "2026-10-30T12:00:00.000Z",
  to: "2026-11-29T12:00:00.000Z",
};
const totals: ProgressTotals = {
  sessions_completed: 5,
  total_reps: 500,
  total_volume: 10000,
  total_duration_min: 300,
  avg_volume_per_session: 2000,
};

describe("Progress Service", () => {
  const userId = "user-123";

  beforeEach(() => {
    jest.clearAllMocks();
    mockStreak.mockResolvedValue(0);
  });

  describe("getSummary", () => {
    it("returns the range's totals, all own workouts counted, with the range and the streak", async () => {
      mockProgressRepo.fetchSummary.mockResolvedValue(totals);
      mockStreak.mockResolvedValue(4);

      const result = await progressService.getSummary(userId, range);

      const expected: ProgressSummary = { ...echo, ...totals, current_streak_days: 4 };
      expect(result).toEqual(expected);
      expect(mockProgressRepo.fetchSummary).toHaveBeenCalledWith(userId, {
        range,
        includePrivate: true,
      });
    });

    it("reads the database on every call, so a new workout shows at once (FR-007)", async () => {
      mockProgressRepo.fetchSummary
        .mockResolvedValueOnce(totals)
        .mockResolvedValueOnce({ ...totals, sessions_completed: 6 });

      const first = await progressService.getSummary(userId, range);
      const second = await progressService.getSummary(userId, range);

      expect(first.sessions_completed).toBe(5);
      expect(second.sessions_completed).toBe(6);
      expect(mockProgressRepo.fetchSummary).toHaveBeenCalledTimes(2);
    });
  });

  describe("currentStreakDays", () => {
    const now = new Date("2026-11-29T15:00:00.000Z");

    it("counts the streak up to now when there is a workout today", async () => {
      mockStreak.mockResolvedValueOnce(3);

      await expect(progressService.currentStreakDays(userId, now)).resolves.toBe(3);
      expect(mockStreak).toHaveBeenCalledTimes(1);
      expect(mockStreak).toHaveBeenCalledWith(userId, now);
    });

    it("keeps a streak that ran until yesterday current, because today isn't over", async () => {
      mockStreak.mockResolvedValueOnce(0).mockResolvedValueOnce(5);

      await expect(progressService.currentStreakDays(userId, now)).resolves.toBe(5);
      expect(mockStreak).toHaveBeenLastCalledWith(userId, new Date("2026-11-28T23:59:59.999Z"));
    });

    it("is zero once a whole day passed without a workout", async () => {
      mockStreak.mockResolvedValue(0);

      await expect(progressService.currentStreakDays(userId, now)).resolves.toBe(0);
    });
  });

  describe("getPersonalRecords", () => {
    it("returns the records the repository found", async () => {
      const records = [
        {
          exercise_id: "ex-1",
          exercise_name: "Back Squat",
          heaviest: { weight_kg: 100, reps: 5, achieved_at: "2026-11-20T08:30:00.000Z" },
          most_reps: null,
        },
      ];
      mockProgressRepo.fetchPersonalRecords.mockResolvedValue(records);

      await expect(progressService.getPersonalRecords(userId)).resolves.toEqual({ data: records });
      expect(mockProgressRepo.fetchPersonalRecords).toHaveBeenCalledWith(userId);
    });
  });

  describe("getTrends", () => {
    it.each(["day", "week", "month"] as const)(
      "returns the trend grouped by %s",
      async (groupBy) => {
        const mockTrends: TrendPoint[] = [
          { date: "2026-11-01T00:00:00.000Z", sessions: 3, volume: 1500 },
        ];
        mockProgressRepo.fetchTrends.mockResolvedValue(mockTrends);

        const result = await progressService.getTrends(userId, range, groupBy);

        expect(result).toEqual({ ...echo, group_by: groupBy, data: mockTrends });
        expect(mockProgressRepo.fetchTrends).toHaveBeenCalledWith(
          userId,
          { range, includePrivate: true },
          groupBy,
        );
      },
    );

    it("reads the trends again on every call", async () => {
      mockProgressRepo.fetchTrends.mockResolvedValue([]);
      await progressService.getTrends(userId, range, "day");
      await progressService.getTrends(userId, range, "day");

      expect(mockProgressRepo.fetchTrends).toHaveBeenCalledTimes(2);
    });
  });

  describe("getExerciseBreakdown", () => {
    it("returns the breakdown for the range", async () => {
      const mockBreakdown: ExerciseBreakdown[] = [
        {
          type_code: "strength",
          sessions: 3,
          total_reps: 90,
          total_volume: 7200,
          total_duration_min: 60,
        },
      ];
      mockProgressRepo.fetchExerciseBreakdown.mockResolvedValue(mockBreakdown);

      const result = await progressService.getExerciseBreakdown(userId, range);

      expect(result).toEqual({ ...echo, data: mockBreakdown });
      expect(mockProgressRepo.fetchExerciseBreakdown).toHaveBeenCalledWith(userId, {
        range,
        includePrivate: true,
      });
    });
  });

  describe("getPlans", () => {
    it("should return plan progress", async () => {
      const mockPlans: PlanProgress[] = [
        {
          id: "plan-123",
          name: "Weekly Training",
          progress_percent: 70,
          session_count: 10,
          completed_count: 7,
        },
      ];

      mockProgressRepo.fetchPlansProgress.mockResolvedValue(mockPlans);

      const result = await progressService.getPlans(userId);

      expect(result).toEqual(mockPlans);
      expect(mockProgressRepo.fetchPlansProgress).toHaveBeenCalledWith(userId);
    });
  });

  describe("buildProgressReport", () => {
    it.each([false, true])(
      "builds the report from one scope (private workouts included: %s)",
      async (includePrivate) => {
        const mockTrends: TrendPoint[] = [
          { date: "2026-11-01T00:00:00.000Z", sessions: 3, volume: 1500 },
        ];
        mockProgressRepo.fetchSummary.mockResolvedValue(totals);
        mockProgressRepo.fetchTrends.mockResolvedValue(mockTrends);
        mockProgressRepo.fetchExerciseBreakdown.mockResolvedValue([]);
        mockProgressRepo.fetchPlansProgress.mockResolvedValue([]);
        const scope = { range, includePrivate };

        const result = await progressService.buildProgressReport(userId, scope, "month");

        expect(result).toMatchObject({
          ...echo,
          group_by: "month",
          include_private: includePrivate,
          summary: totals,
          trends: mockTrends,
          exercises: [],
          plans: [],
        });
        expect(mockProgressRepo.fetchSummary).toHaveBeenCalledWith(userId, scope);
        expect(mockProgressRepo.fetchTrends).toHaveBeenCalledWith(userId, scope, "month");
        expect(mockProgressRepo.fetchExerciseBreakdown).toHaveBeenCalledWith(userId, scope);
      },
    );
  });

  describe("renderProgressReportCsv", () => {
    const report = (plans: PlanProgress[] = []): ProgressReport => ({
      generated_at: "2026-11-29T12:00:00.000Z",
      ...echo,
      group_by: "day",
      include_private: false,
      summary: totals,
      trends: [{ date: "2026-11-01T00:00:00.000Z", sessions: 3, volume: 1500 }],
      exercises: [
        {
          type_code: "strength",
          sessions: 2,
          total_reps: 60,
          total_volume: 4800,
          total_duration_min: 40,
        },
      ],
      plans,
    });

    it("writes the range, the privacy choice and every section", () => {
      const csv = progressService.renderProgressReportCsv(
        report([
          {
            id: "plan-123",
            name: "Weekly Training",
            progress_percent: 70,
            session_count: 10,
            completed_count: 7,
          },
        ]),
      );

      const lines = csv.split(progressService.CSV_LINE_ENDING);
      expect(lines.slice(0, 6)).toEqual([
        "section,metric,value",
        `range,from,${echo.from}`,
        `range,to,${echo.to}`,
        "range,days,30",
        "range,group_by,day",
        "range,include_private,false",
      ]);
      expect(lines).toEqual(
        expect.arrayContaining([
          "summary,sessions_completed,5",
          "trends,2026-11-01T00:00:00.000Z,3,1500",
          "exercises,strength,2,60,4800,40",
          "plans,plan-123,Weekly Training,70,10,7",
        ]),
      );
    });

    it("ends every line with CRLF, never a bare LF (FR-007)", () => {
      const csv = progressService.renderProgressReportCsv(
        report([
          {
            id: "p",
            name: "Two\nlines",
            progress_percent: 0,
            session_count: 0,
            completed_count: 0,
          },
        ]),
      );

      expect(csv.endsWith("\r\n")).toBe(true);
      // The only LF outside a CRLF is inside the quoted field.
      expect(csv.replace(/"[^"]*"/g, "").match(/(?<!\r)\n/g)).toBeNull();
      expect(csv).toContain('"Two\nlines"');
    });

    it("escapes quotes and commas", () => {
      const csv = progressService.renderProgressReportCsv(
        report([
          {
            id: "plan-123",
            name: 'Plan with "quotes" and, commas',
            progress_percent: 70,
            session_count: 10,
            completed_count: 7,
          },
        ]),
      );

      expect(csv).toContain('"Plan with ""quotes"" and, commas"');
    });

    it.each(["=SUM(A1)", "+1", "-cmd", "@x"])(
      "keeps a name starting like a formula (%s) as text",
      (name) => {
        const csv = progressService.renderProgressReportCsv(
          report([{ id: "p", name, progress_percent: 0, session_count: 0, completed_count: 0 }]),
        );

        expect(csv).toContain(`plans,p,'${name},0,0,0`);
      },
    );
  });
});
