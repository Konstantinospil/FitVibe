import type { Request, Response } from "express";
import * as progressController from "../../../../apps/backend/src/modules/progress/progress.controller.js";
import * as progressService from "../../../../apps/backend/src/modules/progress/progress.service.js";

// Mock dependencies
jest.mock("../../../../apps/backend/src/modules/progress/progress.service.js");

const mockProgressService = jest.mocked(progressService);

/** A range of `n` days ending now (a preset period). */
const days = (n: number) => expect.objectContaining({ days: n });
/** An export scope: a range of `n` days, private workouts in or out. */
const exportScope = (n: number, includePrivate = false) =>
  expect.objectContaining({ range: days(n), includePrivate });

describe("Progress Controller", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  const userId = "user-123";

  beforeEach(() => {
    jest.clearAllMocks();

    mockRequest = {
      user: { sub: userId, role: "athlete" },
      body: {},
      query: {},
      params: {},
      headers: {},
    };

    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
    };
  });

  describe("summaryHandler", () => {
    it("should get progress summary successfully", async () => {
      const mockSummary = {
        period: 30,
        sessions_completed: 10,
        total_reps: 100,
        total_volume: 5000,
        total_duration_min: 60,
        avg_volume_per_session: 500,
      };

      mockProgressService.getSummary.mockResolvedValue(mockSummary);

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(mockSummary);
      expect(mockProgressService.getSummary).toHaveBeenCalledWith(userId, days(30));
    });

    it("should use default period when not provided", async () => {
      const mockSummary = {
        period: 30,
        sessions_completed: 5,
        total_reps: 50,
        total_volume: 2500,
        total_duration_min: 30,
        avg_volume_per_session: 500,
      };

      mockProgressService.getSummary.mockResolvedValue(mockSummary);

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getSummary).toHaveBeenCalledWith(userId, days(30));
    });

    it("should handle different period values", async () => {
      const mockSummary = {
        period: 7,
        sessions_completed: 3,
        total_reps: 30,
        total_volume: 1500,
        total_duration_min: 20,
        avg_volume_per_session: 500,
      };

      mockRequest.query = { period: "7" };
      mockProgressService.getSummary.mockResolvedValue(mockSummary);

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getSummary).toHaveBeenCalledWith(userId, days(7));
    });

    it("takes a custom range of calendar dates instead of a period", async () => {
      mockProgressService.getSummary.mockResolvedValue({} as never);
      mockRequest.query = { from: "2026-11-01", to: "2026-11-30" };

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getSummary).toHaveBeenCalledWith(userId, {
        from: new Date("2026-11-01T00:00:00.000Z"),
        to: new Date("2026-11-30T23:59:59.999Z"),
        days: 30,
      });
    });

    it.each([
      [{ from: "2026-11-01" }],
      [{ from: "2026-11-30", to: "2026-11-01" }],
      [{ from: "2025-01-01", to: "2026-03-01" }],
      [{ from: "2026-02-30", to: "2026-03-01" }],
      [{ period: "30", from: "2026-11-01", to: "2026-11-30" }],
    ])("rejects an incomplete, reversed, too long or impossible range %j", async (query) => {
      mockRequest.query = query;

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockProgressService.getSummary).not.toHaveBeenCalled();
    });

    it("should return 400 for invalid period", async () => {
      mockRequest.query = { period: "invalid" };

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.any(Object),
        }),
      );
      expect(mockProgressService.getSummary).not.toHaveBeenCalled();
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await progressController.summaryHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockProgressService.getSummary).not.toHaveBeenCalled();
    });
  });

  describe("trendsHandler", () => {
    it("should get trends successfully", async () => {
      const mockTrends = [{ date: "2024-01-01", sessions: 5, volume: 2500 }];

      mockProgressService.getTrends.mockResolvedValue(mockTrends);

      await progressController.trendsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(mockTrends);
      expect(mockProgressService.getTrends).toHaveBeenCalledWith(userId, days(30), "day");
    });

    it("should use default group_by when not provided", async () => {
      const mockTrends = [{ date: "2024-01-01", sessions: 5, volume: 2500 }];

      mockProgressService.getTrends.mockResolvedValue(mockTrends);

      await progressController.trendsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getTrends).toHaveBeenCalledWith(userId, days(30), "day");
    });

    it("should handle group_by week", async () => {
      const mockTrends = [{ date: "2024-01-01", sessions: 5, volume: 2500 }];

      mockRequest.query = { period: "90", group_by: "week" };
      mockProgressService.getTrends.mockResolvedValue(mockTrends);

      await progressController.trendsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getTrends).toHaveBeenCalledWith(userId, days(90), "week");
    });

    it("groups by month", async () => {
      mockProgressService.getTrends.mockResolvedValue({} as never);
      mockRequest.query = { from: "2026-01-01", to: "2026-06-30", group_by: "month" };

      await progressController.trendsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getTrends).toHaveBeenCalledWith(userId, days(181), "month");
    });

    it("should return 400 for invalid query", async () => {
      mockRequest.query = { period: "invalid" };

      await progressController.trendsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockProgressService.getTrends).not.toHaveBeenCalled();
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await progressController.trendsHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockProgressService.getTrends).not.toHaveBeenCalled();
    });
  });

  describe("exercisesHandler", () => {
    it("should get exercise breakdown successfully", async () => {
      const mockBreakdown = [
        { type_code: "strength", sessions: 5, total_reps: 50, total_volume: 2500 },
      ];

      mockProgressService.getExerciseBreakdown.mockResolvedValue(mockBreakdown);

      await progressController.exercisesHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(mockBreakdown);
      expect(mockProgressService.getExerciseBreakdown).toHaveBeenCalledWith(userId, days(90));
    });

    it("should use default period when not provided", async () => {
      const mockBreakdown = [
        { type_code: "strength", sessions: 5, total_reps: 50, total_volume: 2500 },
      ];

      mockProgressService.getExerciseBreakdown.mockResolvedValue(mockBreakdown);

      await progressController.exercisesHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getExerciseBreakdown).toHaveBeenCalledWith(userId, days(90));
    });

    it("should handle different period values", async () => {
      const mockBreakdown = [
        { type_code: "strength", sessions: 3, total_reps: 30, total_volume: 1500 },
      ];

      mockRequest.query = { period: "7" };
      mockProgressService.getExerciseBreakdown.mockResolvedValue(mockBreakdown);

      await progressController.exercisesHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.getExerciseBreakdown).toHaveBeenCalledWith(userId, days(7));
    });

    it("should return 400 for invalid period", async () => {
      mockRequest.query = { period: "invalid" };

      await progressController.exercisesHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockProgressService.getExerciseBreakdown).not.toHaveBeenCalled();
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await progressController.exercisesHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockProgressService.getExerciseBreakdown).not.toHaveBeenCalled();
    });
  });

  describe("plansHandler", () => {
    it("should get plans successfully", async () => {
      const mockPlans = [
        {
          id: "plan-1",
          name: "Test Plan",
          status: "active",
          progress_percent: 50,
          session_count: 5,
          completed_count: 2,
        },
      ];

      mockProgressService.getPlans.mockResolvedValue(mockPlans);

      await progressController.plansHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(mockPlans);
      expect(mockProgressService.getPlans).toHaveBeenCalledWith(userId);
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await progressController.plansHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockProgressService.getPlans).not.toHaveBeenCalled();
    });
  });

  describe("personalRecordsHandler", () => {
    it("returns the athlete's personal records", async () => {
      const payload = {
        data: [
          {
            exercise_id: "ex-1",
            exercise_name: "Back Squat",
            heaviest: { weight_kg: 100, reps: 5, achieved_at: "2026-11-20T08:30:00.000Z" },
            most_reps: null,
          },
        ],
      };
      mockProgressService.getPersonalRecords.mockResolvedValue(payload);

      await progressController.personalRecordsHandler(
        mockRequest as Request,
        mockResponse as Response,
      );

      expect(mockResponse.json).toHaveBeenCalledWith(payload);
      expect(mockProgressService.getPersonalRecords).toHaveBeenCalledWith(userId);
    });

    it("returns 401 when not authenticated", async () => {
      mockRequest.user = undefined;

      await progressController.personalRecordsHandler(
        mockRequest as Request,
        mockResponse as Response,
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockProgressService.getPersonalRecords).not.toHaveBeenCalled();
    });
  });

  describe("exportHandler", () => {
    it("should export progress report as JSON", async () => {
      const mockReport = {
        period: 30,
        group_by: "week",
        summary: {
          sessions_completed: 10,
          total_volume: 5000,
        },
        trends: [{ date: "2024-01-01", sessions: 5, volume: 2500 }],
      };

      mockRequest.query = { format: "json", period: "30", group_by: "week" };
      mockProgressService.buildProgressReport.mockResolvedValue(mockReport);

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(mockReport);
      expect(mockProgressService.buildProgressReport).toHaveBeenCalledWith(
        userId,
        exportScope(30),
        "week",
      );
    });

    it("should export progress report as CSV", async () => {
      const mockReport = {
        period: 30,
        from: "2026-10-30T12:00:00.000Z",
        to: "2026-11-29T12:00:00.000Z",
        group_by: "week",
        summary: {
          sessions_completed: 10,
          total_volume: 5000,
        },
        trends: [{ date: "2024-01-01", sessions: 5, volume: 2500 }],
      };
      const mockCsv = "date,sessions,volume\n2024-01-01,5,2500\n";

      mockRequest.query = { format: "csv", period: "30", group_by: "week" };
      mockProgressService.buildProgressReport.mockResolvedValue(mockReport);
      mockProgressService.renderProgressReportCsv.mockReturnValue(mockCsv);

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        "Content-Type",
        "text/csv; charset=utf-8",
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        "Content-Disposition",
        'attachment; filename="progress-report-2026-10-30_2026-11-29-week.csv"',
      );
      expect(mockResponse.send).toHaveBeenCalledWith(mockCsv);
      expect(mockProgressService.renderProgressReportCsv).toHaveBeenCalledWith(mockReport);
    });

    it("should use default format when not provided", async () => {
      const mockReport = {
        period: 30,
        group_by: "week",
        summary: {
          sessions_completed: 10,
          total_volume: 5000,
        },
        trends: [],
      };

      mockRequest.query = { period: "30", group_by: "week" };
      mockProgressService.buildProgressReport.mockResolvedValue(mockReport);

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.json).toHaveBeenCalledWith(mockReport);
    });

    it("should use default group_by when not provided", async () => {
      const mockReport = {
        period: 30,
        group_by: "week",
        summary: {
          sessions_completed: 10,
          total_volume: 5000,
        },
        trends: [],
      };

      mockRequest.query = { period: "30", format: "json" };
      mockProgressService.buildProgressReport.mockResolvedValue(mockReport);

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.buildProgressReport).toHaveBeenCalledWith(
        userId,
        exportScope(30),
        "week",
      );
    });

    it("leaves private workouts out unless include_private=true (FR-007)", async () => {
      mockProgressService.buildProgressReport.mockResolvedValue({} as never);

      mockRequest.query = { period: "90", include_private: "true", group_by: "month" };
      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);
      expect(mockProgressService.buildProgressReport).toHaveBeenLastCalledWith(
        userId,
        exportScope(90, true),
        "month",
      );

      mockRequest.query = { period: "90", include_private: "false" };
      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);
      expect(mockProgressService.buildProgressReport).toHaveBeenLastCalledWith(
        userId,
        exportScope(90, false),
        "week",
      );
    });

    it("exports a custom range of calendar dates", async () => {
      mockProgressService.buildProgressReport.mockResolvedValue({} as never);
      mockRequest.query = { from: "2026-01-01", to: "2026-03-31" };

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockProgressService.buildProgressReport).toHaveBeenCalledWith(
        userId,
        expect.objectContaining({
          range: {
            from: new Date("2026-01-01T00:00:00.000Z"),
            to: new Date("2026-03-31T23:59:59.999Z"),
            days: 90,
          },
        }),
        "week",
      );
    });

    it("should return 400 for invalid query", async () => {
      mockRequest.query = { period: "invalid" };

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockProgressService.buildProgressReport).not.toHaveBeenCalled();
    });

    it("should return 400 for invalid format", async () => {
      mockRequest.query = { format: "xml", period: "30" };

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockProgressService.buildProgressReport).not.toHaveBeenCalled();
    });

    it("should return 401 when not authenticated", async () => {
      mockRequest.user = undefined;
      mockRequest.query = { format: "json", period: "30" };

      await progressController.exportHandler(mockRequest as Request, mockResponse as Response);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockProgressService.buildProgressReport).not.toHaveBeenCalled();
    });
  });
});
