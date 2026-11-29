import * as progressService from "../../../../apps/backend/src/modules/progress/progress.service.js";
import * as progressRepository from "../../../../apps/backend/src/modules/progress/progress.repository.js";
import { calculateCurrentStreak } from "../../../../apps/backend/src/modules/points/streaks.service.js";
import type {
  ProgressSummary,
  TrendsPayload,
  ExercisesPayload,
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

describe("Progress Service", () => {
  const userId = "user-123";

  beforeEach(() => {
    jest.clearAllMocks();
    mockStreak.mockResolvedValue(0);
  });

  describe("getSummary", () => {
    const totals = {
      period: 7,
      sessions_completed: 5,
      total_reps: 500,
      total_volume: 10000,
      total_duration_min: 300,
      avg_volume_per_session: 2000,
    };

    it("returns the period totals with the current streak", async () => {
      mockProgressRepo.fetchSummary.mockResolvedValue(totals);
      mockStreak.mockResolvedValue(4);

      const result = await progressService.getSummary(userId, 7);

      const expected: ProgressSummary = { ...totals, current_streak_days: 4 };
      expect(result).toEqual(expected);
      expect(mockProgressRepo.fetchSummary).toHaveBeenCalledWith(userId, 7);
    });

    it("reads the database on every call, so a new workout shows at once (FR-007)", async () => {
      mockProgressRepo.fetchSummary
        .mockResolvedValueOnce(totals)
        .mockResolvedValueOnce({ ...totals, sessions_completed: 6 });

      const first = await progressService.getSummary(userId, 7);
      const second = await progressService.getSummary(userId, 7);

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
    it("should return progress trends", async () => {
      const mockTrends: TrendPoint[] = [
        {
          date: "2024-01-01",
          sessions: 3,
          volume: 1500,
        },
      ];

      mockProgressRepo.fetchTrends.mockResolvedValue(mockTrends);

      const result = await progressService.getTrends(userId, 30, "day");

      expect(result.period).toBe(30);
      expect(result.group_by).toBe("day");
      expect(result.data).toEqual(mockTrends);
      expect(mockProgressRepo.fetchTrends).toHaveBeenCalledWith(userId, 30, "day");
    });

    it("reads the trends again on every call", async () => {
      const mockTrends: TrendPoint[] = [];

      mockProgressRepo.fetchTrends.mockResolvedValue(mockTrends);
      await progressService.getTrends(userId, 30, "day");
      await progressService.getTrends(userId, 30, "day");

      expect(mockProgressRepo.fetchTrends).toHaveBeenCalledTimes(2);
    });
  });

  describe("getExerciseBreakdown", () => {
    it("should return exercise breakdown", async () => {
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

      const result = await progressService.getExerciseBreakdown(userId, 7);

      expect(result.period).toBe(7);
      expect(result.data).toEqual(mockBreakdown);
      expect(mockProgressRepo.fetchExerciseBreakdown).toHaveBeenCalledWith(userId, 7);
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
    it("should build progress report", async () => {
      const mockSummary: ProgressSummary = {
        period: 30,
        sessions_completed: 20,
        total_reps: 2000,
        total_volume: 40000,
        total_duration_min: 1200,
        avg_volume_per_session: 2000,
      };

      const mockTrends: TrendPoint[] = [
        {
          date: "2024-01-01",
          sessions: 3,
          volume: 1500,
        },
      ];

      const mockBreakdown: ExerciseBreakdown[] = [];

      mockProgressRepo.fetchSummary.mockResolvedValue(mockSummary);
      mockProgressRepo.fetchTrends.mockResolvedValue(mockTrends);
      mockProgressRepo.fetchExerciseBreakdown.mockResolvedValue(mockBreakdown);
      mockProgressRepo.fetchPlansProgress.mockResolvedValue([]);

      const result = await progressService.buildProgressReport(userId, 30, "day");

      expect(result.summary).toEqual(mockSummary);
      expect(result.trends).toEqual(mockTrends);
      expect(result.exercises).toEqual(mockBreakdown);
      expect(result.period).toBe(30);
      expect(result.group_by).toBe("day");
    });
  });

  describe("renderProgressReportCsv", () => {
    it("should render progress report as CSV", () => {
      const mockReport: ProgressReport = {
        generated_at: new Date().toISOString(),
        period: 7,
        group_by: "day",
        summary: {
          period: 7,
          sessions_completed: 5,
          total_reps: 500,
          total_volume: 10000,
          total_duration_min: 300,
          avg_volume_per_session: 2000,
        },
        trends: [
          {
            date: "2024-01-01",
            sessions: 3,
            volume: 1500,
          },
        ],
        exercises: [
          {
            type_code: "strength",
            sessions: 2,
            total_reps: 60,
            total_volume: 4800,
            total_duration_min: 40,
          },
        ],
        plans: [
          {
            id: "plan-123",
            name: "Weekly Training",
            progress_percent: 70,
            session_count: 10,
            completed_count: 7,
          },
        ],
      };

      const csv = progressService.renderProgressReportCsv(mockReport);

      expect(csv).toContain("section,metric,value");
      expect(csv).toContain("summary,sessions_completed,5");
      expect(csv).toContain("trends,date,sessions,volume");
      expect(csv).toContain("exercises,type_code,sessions");
      expect(csv).toContain("plans,id,name");
    });

    it("should escape CSV values with commas and quotes", () => {
      const mockReport: ProgressReport = {
        generated_at: new Date().toISOString(),
        period: 7,
        group_by: "day",
        summary: {
          period: 7,
          sessions_completed: 5,
          total_reps: 500,
          total_volume: 10000,
          total_duration_min: 300,
          avg_volume_per_session: 2000,
        },
        trends: [],
        exercises: [],
        plans: [
          {
            id: "plan-123",
            name: 'Plan with "quotes" and, commas',
            progress_percent: 70,
            session_count: 10,
            completed_count: 7,
          },
        ],
      };

      const csv = progressService.renderProgressReportCsv(mockReport);

      expect(csv).toContain('"Plan with ""quotes"" and, commas"');
    });
  });
});
