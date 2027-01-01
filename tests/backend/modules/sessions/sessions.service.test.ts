import { db } from "../../../../apps/backend/src/db/connection.js";
import * as profileRepository from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import { AGE_RESTRICTED_CODE } from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "../../test-helpers/age.js";
import * as sessionsService from "../../../../apps/backend/src/modules/sessions/sessions.service.js";
import * as sessionsRepository from "../../../../apps/backend/src/modules/sessions/sessions.repository.js";
import * as plansService from "../../../../apps/backend/src/modules/plans/plans.service.js";
import * as gamificationProjection from "../../../../apps/backend/src/modules/points/gamification-projection.service.js";
import * as auditUtil from "../../../../apps/backend/src/modules/common/audit.util.js";
import * as publicationService from "../../../../apps/backend/src/modules/feed/feed.publication.service.js";
import * as feedAccess from "../../../../apps/backend/src/modules/feed/feed.access.js";
import * as workoutsRepository from "../../../../apps/backend/src/modules/workouts/workouts.repository.js";
import { HttpError } from "../../../../apps/backend/src/utils/http.js";
import type {
  CreateSessionDTO,
  UpdateSessionDTO,
  CloneSessionDTO,
  SessionRecurrenceDTO,
  Session,
  SessionWithExercises,
  SessionExercise,
} from "../../../../apps/backend/src/modules/sessions/sessions.types.js";

// Mock dependencies
jest.mock("../../../../apps/backend/src/modules/sessions/sessions.repository.js");
jest.mock("../../../../apps/backend/src/modules/plans/plans.service.js");
jest.mock("../../../../apps/backend/src/modules/points/gamification-projection.service.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");
jest.mock("../../../../apps/backend/src/modules/feed/feed.publication.service.js");
jest.mock("../../../../apps/backend/src/modules/feed/feed.access.js");
jest.mock("../../../../apps/backend/src/modules/workouts/workouts.repository.js");

const mockSessionsRepo = jest.mocked(sessionsRepository);
const mockPlansService = jest.mocked(plansService);
const mockGamificationProjection = jest.mocked(gamificationProjection);
const mockAuditUtil = jest.mocked(auditUtil);
const mockPublicationService = jest.mocked(publicationService);
const mockFeedAccess = jest.mocked(feedAccess);
const mockWorkoutsRepo = jest.mocked(workoutsRepository);

// Mock db
jest.mock("../../../../apps/backend/src/db/connection.js", () => {
  const createQueryBuilder = (defaultValue: unknown = 1) => {
    const builder = Object.assign(Promise.resolve(defaultValue), {
      where: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      first: jest.fn().mockResolvedValue({ id: "plan-123", user_id: "user-123" }),
      update: jest.fn().mockResolvedValue(1),
      insert: jest.fn().mockResolvedValue([]),
    });
    return builder;
  };

  // Create a transaction object that can be used as a query builder and called as a function
  const createTrx = () => {
    const builder = createQueryBuilder({ id: "plan-123", user_id: "user-123" });
    // Make it callable like trx("plans") - Knex transaction is both a function and has query builder methods
    const callableBuilder = jest.fn((table: string) => builder) as jest.Mock;
    // Copy all builder methods to the callable function
    Object.keys(builder).forEach((key) => {
      if (typeof builder[key as keyof typeof builder] === "function") {
        (callableBuilder as unknown as Record<string, unknown>)[key] = (
          builder[key as keyof typeof builder] as () => unknown
        ).bind(builder);
      } else {
        (callableBuilder as unknown as Record<string, unknown>)[key] =
          builder[key as keyof typeof builder];
      }
    });
    return callableBuilder as typeof builder & jest.Mock;
  };

  const mockTransaction = jest.fn((cb: (trx: ReturnType<typeof createTrx>) => Promise<void>) =>
    cb(createTrx()),
  );

  const mockDbFunction = jest.fn(createQueryBuilder) as jest.Mock & {
    transaction: jest.Mock;
  };
  mockDbFunction.transaction = mockTransaction;

  return {
    db: mockDbFunction,
  };
});

const mockDb = jest.mocked(db);

// FR-017: these suites run as an adult unless a test says otherwise.
const mockDateOfBirth = jest.spyOn(profileRepository, "getDateOfBirth");
describe("Sessions Service", () => {
  const userId = "user-123";
  const sessionId = "session-123";

  beforeEach(() => {
    jest.clearAllMocks();
    mockDateOfBirth.mockResolvedValue(ADULT_TEST_DATE_OF_BIRTH);
    mockGamificationProjection.markGamificationStale.mockResolvedValue(undefined);
  });

  describe("getAll", () => {
    it("should return paginated sessions", async () => {
      const query = { page: 1, limit: 10 };
      const expectedResult = {
        items: [],
        total: 0,
        page: 1,
        limit: 10,
      };

      mockSessionsRepo.listSessions.mockResolvedValue(expectedResult);

      const result = await sessionsService.getAll(userId, query);

      expect(result).toEqual(expectedResult);
      expect(mockSessionsRepo.listSessions).toHaveBeenCalledWith(userId, query);
    });
  });

  describe("getOne", () => {
    it("should return session when found", async () => {
      const mockSession: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: new Date().toISOString(),
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockFeedAccess.loadSessionOrThrow.mockResolvedValue(mockSession);
      mockFeedAccess.ensureSessionInteractionAllowed.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockSession);

      const result = await sessionsService.getOne(userId, sessionId);

      expect(result).toEqual(mockSession);
      expect(mockSessionsRepo.getSessionWithDetails).toHaveBeenCalledWith(sessionId, userId);
    });

    it("hides the saved Library workout from anyone but the owner (ADR-052)", async () => {
      const mockSession = {
        id: sessionId,
        owner_id: "another-athlete",
        planned_at: new Date().toISOString(),
        status: "completed",
        visibility: "public",
        exercises: [],
        saved_workout: { id: "workout-1", name: "Leg day" },
      } as unknown as SessionWithExercises;
      mockFeedAccess.loadSessionOrThrow.mockResolvedValue(mockSession);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockSession);

      const result = await sessionsService.getOne(userId, sessionId);

      expect(result.saved_workout).toBeNull();
    });

    it("should throw 404 when session not found", async () => {
      mockFeedAccess.loadSessionOrThrow.mockResolvedValue({
        id: sessionId,
        owner_id: userId,
        status: "planned",
        visibility: "private",
        completed_at: null,
      });
      mockFeedAccess.ensureSessionInteractionAllowed.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(null);

      await expect(sessionsService.getOne(userId, sessionId)).rejects.toThrow(HttpError);
      await expect(sessionsService.getOne(userId, sessionId)).rejects.toThrow("SESSION_NOT_FOUND");
    });
  });

  describe("createOne", () => {
    const validDto: CreateSessionDTO = {
      title: "Test Session",
      planned_at: new Date().toISOString(),
      visibility: "private",
    };

    it("should create a session with minimal data", async () => {
      const mockCreated: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: validDto.planned_at,
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCreated);

      const result = await sessionsService.createOne(userId, validDto);

      expect(result).toEqual(mockCreated);
      expect(mockSessionsRepo.createSession).toHaveBeenCalled();
      expect(mockAuditUtil.insertAudit).toHaveBeenCalled();
    });

    it.each(["public", "followers", "link"] as const)(
      "refuses visibility %s for a restricted account before any write (FR-017)",
      async (visibility) => {
        mockDateOfBirth.mockResolvedValueOnce(null);
        await expect(
          sessionsService.createOne(userId, { ...validDto, visibility }),
        ).rejects.toMatchObject({ status: 403, code: AGE_RESTRICTED_CODE });
        expect(mockSessionsRepo.createSession).not.toHaveBeenCalled();
      },
    );

    it("should create a session with exercises", async () => {
      const dtoWithExercises: CreateSessionDTO = {
        ...validDto,
        exercises: [
          {
            order: 1,
            exercise_id: "exercise-1",
            planned: {
              sets: 3,
              reps: 10,
              load: 50,
            },
          },
        ],
      };

      const mockCreated: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: validDto.planned_at,
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.replaceSessionExercises.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCreated);
      mockSessionsRepo.refreshSessionSummary.mockResolvedValue(undefined);

      const result = await sessionsService.createOne(userId, dtoWithExercises);

      expect(result).toEqual(mockCreated);
      expect(mockSessionsRepo.replaceSessionExercises).toHaveBeenCalled();
    });

    it("should validate plan exists when plan_id provided", async () => {
      const dtoWithPlan: CreateSessionDTO = {
        ...validDto,
        plan_id: "plan-123",
      };

      const mockCreated: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        plan_id: "plan-123",
        title: "Test Session",
        planned_at: validDto.planned_at,
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCreated);
      mockPlansService.recomputeProgress.mockResolvedValue(undefined);

      await sessionsService.createOne(userId, dtoWithPlan);

      expect(mockPlansService.recomputeProgress).toHaveBeenCalledWith(
        userId,
        "plan-123",
        expect.anything(),
      );
    });

    it("should throw error when session creation fails", async () => {
      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(null);

      await expect(sessionsService.createOne(userId, validDto)).rejects.toThrow(HttpError);
      await expect(sessionsService.createOne(userId, validDto)).rejects.toThrow(
        "SESSION_CREATE_FAILED",
      );
    });

    it("should validate exercise order", async () => {
      const dtoWithInvalidOrder: CreateSessionDTO = {
        ...validDto,
        exercises: [
          {
            order: 0, // Invalid: must be >= 1
            exercise_id: "exercise-1",
          },
        ],
      };

      await expect(sessionsService.createOne(userId, dtoWithInvalidOrder)).rejects.toThrow(
        HttpError,
      );
    });

    it("should validate duplicate exercise orders", async () => {
      const dtoWithDuplicateOrder: CreateSessionDTO = {
        ...validDto,
        exercises: [
          {
            order: 1,
            exercise_id: "exercise-1",
          },
          {
            order: 1, // Duplicate
            exercise_id: "exercise-2",
          },
        ],
      };

      await expect(sessionsService.createOne(userId, dtoWithDuplicateOrder)).rejects.toThrow(
        HttpError,
      );
    });

    it("should validate negative values in exercise attributes", async () => {
      const dtoWithNegative: CreateSessionDTO = {
        ...validDto,
        exercises: [
          {
            order: 1,
            exercise_id: "exercise-1",
            planned: {
              sets: -1, // Invalid: cannot be negative
            },
          },
        ],
      };

      await expect(sessionsService.createOne(userId, dtoWithNegative)).rejects.toThrow(HttpError);
    });

    it("should validate RPE range", async () => {
      const dtoWithInvalidRPE: CreateSessionDTO = {
        ...validDto,
        exercises: [
          {
            order: 1,
            exercise_id: "exercise-1",
            planned: {
              rpe: 11, // Invalid: must be 1-10
            },
          },
        ],
      };

      await expect(sessionsService.createOne(userId, dtoWithInvalidRPE)).rejects.toThrow(HttpError);
    });

    it("should validate interval format", async () => {
      const dtoWithInvalidInterval: CreateSessionDTO = {
        ...validDto,
        exercises: [
          {
            order: 1,
            exercise_id: "exercise-1",
            planned: {
              duration: "invalid", // Invalid: must be ISO 8601 or HH:MM:SS
            },
          },
        ],
      };

      await expect(sessionsService.createOne(userId, dtoWithInvalidInterval)).rejects.toThrow(
        HttpError,
      );
    });

    it("should handle empty title and notes", async () => {
      const dtoWithEmptyStrings: CreateSessionDTO = {
        title: "   ", // Whitespace only
        notes: "", // Empty string
        planned_at: new Date().toISOString(),
        visibility: "private",
      };

      const mockCreated: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: null,
        planned_at: dtoWithEmptyStrings.planned_at,
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCreated);

      const result = await sessionsService.createOne(userId, dtoWithEmptyStrings);

      expect(result).toEqual(mockCreated);
    });

    it("should refresh summary when session is created with completed status", async () => {
      const mockCreated: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: validDto.planned_at,
        status: "completed", // Completed status
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCreated);
      mockSessionsRepo.refreshSessionSummary.mockResolvedValue(undefined);

      await sessionsService.createOne(userId, validDto);

      expect(mockSessionsRepo.refreshSessionSummary).toHaveBeenCalled();
    });

    it("should not refresh summary when no exercises and status is not completed", async () => {
      const mockCreated: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Test Session",
        planned_at: validDto.planned_at,
        status: "planned", // Not completed
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCreated);

      await sessionsService.createOne(userId, validDto);

      expect(mockSessionsRepo.refreshSessionSummary).not.toHaveBeenCalled();
    });
  });

  describe("updateOne", () => {
    const existingSession: Session = {
      id: sessionId,
      owner_id: userId,
      title: "Existing Session",
      planned_at: new Date().toISOString(),
      status: "planned",
      visibility: "private",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    it("should update session title", async () => {
      const updateDto: UpdateSessionDTO = {
        title: "Updated Title",
      };

      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        title: "Updated Title",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      const result = await sessionsService.updateOne(userId, sessionId, updateDto);

      expect(result.title).toBe("Updated Title");
      expect(mockSessionsRepo.updateSession).toHaveBeenCalled();
    });

    describe("interval and circuit blocks (ADR-046)", () => {
      it("refuses blocks sent without the exercises they group", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);

        await expect(
          sessionsService.updateOne(userId, sessionId, {
            blocks: [{ ref: 1, kind: "circuit", rounds: 3 }],
          }),
        ).rejects.toMatchObject({ status: 400, code: "E.SESSION.BLOCKS_WITHOUT_EXERCISES" });
        expect(mockSessionsRepo.updateSession).not.toHaveBeenCalled();
      });

      it("replaces the exercises and their blocks together", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...existingSession,
          exercises: [],
          blocks: [],
        } as SessionWithExercises);

        await sessionsService.updateOne(userId, sessionId, {
          exercises: [
            { order: 1, block_ref: 1 },
            { order: 2, block_ref: 1 },
          ],
          blocks: [{ ref: 1, kind: "circuit", rounds: 3 }],
        });

        const [, , structure] = mockSessionsRepo.replaceSessionExercises.mock.calls[0];
        expect(structure.blocks).toEqual([expect.objectContaining({ kind: "circuit", rounds: 3 })]);
        expect(structure.exercises.map((item) => item.block_id)).toEqual([
          structure.blocks[0].id,
          structure.blocks[0].id,
        ]);
      });
    });

    describe("result note (ADR-044)", () => {
      it("refuses a result note on a session that is not completed", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);

        await expect(
          sessionsService.updateOne(userId, sessionId, { result_note: "Felt strong" }),
        ).rejects.toMatchObject({ status: 400, code: "E.SESSION.RESULT_NOTE_WITHOUT_RESULT" });
        expect(mockSessionsRepo.updateSession).not.toHaveBeenCalled();
      });

      it("saves the note with the finish, apart from the plan's notes", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue({
          ...existingSession,
          status: "in_progress",
          notes: "Keep the rest short",
        });
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...existingSession,
          exercises: [],
        } as SessionWithExercises);

        await sessionsService.updateOne(userId, sessionId, {
          status: "completed",
          result_note: "  Felt strong  ",
        });

        const updates = mockSessionsRepo.updateSession.mock.calls[0][2];
        expect(updates).toMatchObject({ status: "completed", result_note: "Felt strong" });
        expect(updates).not.toHaveProperty("notes");
      });

      it("lets the athlete edit the note of a completed workout without reopening it", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue({
          ...existingSession,
          status: "completed",
        });
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...existingSession,
          exercises: [],
        } as SessionWithExercises);

        await sessionsService.updateOne(userId, sessionId, { result_note: "" });

        expect(mockSessionsRepo.updateSession.mock.calls[0][2]).toMatchObject({
          result_note: null,
        });
      });

      it("refuses intake when creating a planned session (ADR-045)", async () => {
        await expect(
          sessionsService.createOne(userId, {
            planned_at: new Date().toISOString(),
            intake: [{ kind: "water", amount: 500 }],
          }),
        ).rejects.toMatchObject({ status: 400, code: "E.SESSION.INTAKE_WITHOUT_RESULT" });
      });

      it("refuses a result note when creating a planned session", async () => {
        await expect(
          sessionsService.createOne(userId, {
            planned_at: new Date().toISOString(),
            result_note: "Too early",
          }),
        ).rejects.toMatchObject({ status: 400, code: "E.SESSION.RESULT_NOTE_WITHOUT_RESULT" });
      });
    });

    describe("rescheduling and resizing (US-4.3-AC03)", () => {
      const plannedAt = "2026-11-02T08:00:00.000Z";
      const scheduledSession: Session = {
        ...existingSession,
        planned_at: plannedAt,
        planned_duration_min: 60,
      };
      const target = "2026-11-04T08:00:00.000Z";

      it("rejects a move that overlaps another session with 422 and the conflicting session IDs", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(scheduledSession);
        mockSessionsRepo.findOverlappingSessions.mockResolvedValue([
          { id: "other-session", planned_at: target, planned_duration_min: 45 },
        ]);

        const attempt = sessionsService.updateOne(userId, sessionId, { planned_at: target });

        await expect(attempt).rejects.toMatchObject({
          status: 422,
          code: "E.SESSION.SCHEDULE_CONFLICT",
          details: { conflictingSessionIds: ["other-session"] },
        });
        expect(mockSessionsRepo.findOverlappingSessions).toHaveBeenCalledWith(
          userId,
          [{ start: target, durationMin: 60 }],
          { excludeSessionId: sessionId },
          expect.anything(),
        );
        expect(mockSessionsRepo.updateSession).not.toHaveBeenCalled();
      });

      it("saves a move into free time", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(scheduledSession);
        mockSessionsRepo.findOverlappingSessions.mockResolvedValue([]);
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...scheduledSession,
          planned_at: target,
          exercises: [],
        } as SessionWithExercises);

        const result = await sessionsService.updateOne(userId, sessionId, { planned_at: target });

        expect(result.planned_at).toBe(target);
        expect(mockSessionsRepo.updateSession).toHaveBeenCalledWith(
          sessionId,
          userId,
          expect.objectContaining({ planned_at: target }),
          expect.anything(),
        );
      });

      it("checks a resize against the session's current start and its new length", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(scheduledSession);
        mockSessionsRepo.findOverlappingSessions.mockResolvedValue([]);
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...scheduledSession,
          planned_duration_min: 90,
          exercises: [],
        } as SessionWithExercises);

        await sessionsService.updateOne(userId, sessionId, { planned_duration_min: 90 });

        expect(mockSessionsRepo.findOverlappingSessions).toHaveBeenCalledWith(
          userId,
          [{ start: plannedAt, durationMin: 90 }],
          { excludeSessionId: sessionId },
          expect.anything(),
        );
        expect(mockSessionsRepo.updateSession).toHaveBeenCalledWith(
          sessionId,
          userId,
          expect.objectContaining({ planned_duration_min: 90 }),
          expect.anything(),
        );
      });

      it("rejects a resize that overlaps the next session", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(scheduledSession);
        mockSessionsRepo.findOverlappingSessions.mockResolvedValue([
          { id: "next-session", planned_at: "2026-11-02T09:30:00.000Z", planned_duration_min: 60 },
        ]);

        await expect(
          sessionsService.updateOne(userId, sessionId, { planned_duration_min: 120 }),
        ).rejects.toMatchObject({
          status: 422,
          details: { conflictingSessionIds: ["next-session"] },
        });
        expect(mockSessionsRepo.updateSession).not.toHaveBeenCalled();
      });

      it("skips the overlap lookup when neither start nor length changes", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(scheduledSession);
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...scheduledSession,
          exercises: [],
        } as SessionWithExercises);

        await sessionsService.updateOne(userId, sessionId, {
          planned_at: plannedAt,
          planned_duration_min: 60,
        });

        expect(mockSessionsRepo.findOverlappingSessions).not.toHaveBeenCalled();
        expect(mockSessionsRepo.updateSession).toHaveBeenCalled();
      });

      it("does not check overlaps for a session being canceled", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue(scheduledSession);
        mockSessionsRepo.updateSession.mockResolvedValue(1);
        mockSessionsRepo.getSessionWithDetails.mockResolvedValue({
          ...scheduledSession,
          status: "canceled",
          exercises: [],
        } as SessionWithExercises);

        await sessionsService.updateOne(userId, sessionId, {
          planned_at: target,
          status: "canceled",
        });

        expect(mockSessionsRepo.findOverlappingSessions).not.toHaveBeenCalled();
      });

      it("treats a planned-length change on a completed session as a correction", async () => {
        mockSessionsRepo.getSessionById.mockResolvedValue({
          ...scheduledSession,
          status: "completed",
        });

        await expect(
          sessionsService.updateOne(userId, sessionId, { planned_duration_min: 30 }),
        ).rejects.toMatchObject({ status: 409, code: "E.SESSION.REOPEN_REQUIRED" });
      });
    });

    it("should throw 404 when session not found", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue(null);

      await expect(
        sessionsService.updateOne(userId, sessionId, { title: "New Title" }),
      ).rejects.toThrow(HttpError);
      await expect(
        sessionsService.updateOne(userId, sessionId, { title: "New Title" }),
      ).rejects.toThrow("SESSION_NOT_FOUND");
    });

    it("should validate status transitions", async () => {
      const completedSession: Session = {
        ...existingSession,
        status: "completed",
      };

      mockSessionsRepo.getSessionById.mockResolvedValue(completedSession);

      // Cannot transition from completed to any other status
      await expect(
        sessionsService.updateOne(userId, sessionId, { status: "planned" }),
      ).rejects.toThrow(HttpError);
      await expect(
        sessionsService.updateOne(userId, sessionId, { status: "planned" }),
      ).rejects.toThrow("Invalid status transition");
    });

    it("should allow valid status transition from planned to in_progress", async () => {
      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        status: "in_progress",
        started_at: new Date().toISOString(),
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      const result = await sessionsService.updateOne(userId, sessionId, {
        status: "in_progress",
      });

      expect(result.status).toBe("in_progress");
    });

    it("should mark and schedule gamification reconciliation when status changes to completed", async () => {
      const inProgressSession: Session = {
        ...existingSession,
        status: "in_progress",
        started_at: new Date().toISOString(),
      };

      const mockUpdated: SessionWithExercises = {
        ...inProgressSession,
        status: "completed",
        completed_at: new Date().toISOString(),
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(inProgressSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      await sessionsService.updateOne(userId, sessionId, { status: "completed" });

      expect(mockGamificationProjection.markGamificationStale).toHaveBeenCalledWith(
        userId,
        false,
        expect.anything(),
      );
      expect(mockGamificationProjection.scheduleGamificationReconciliation).toHaveBeenCalledWith(
        userId,
        sessionId,
        false,
      );
    });

    it("forces a full gamification rebuild when a corrected session is recompleted", async () => {
      const correctedSession: Session = {
        ...existingSession,
        status: "in_progress",
        started_at: new Date().toISOString(),
        gamification_rebuild_required: true,
      };

      const mockUpdated: SessionWithExercises = {
        ...correctedSession,
        status: "completed",
        completed_at: "2026-09-23T12:00:00.000Z",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(correctedSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      await sessionsService.updateOne(userId, sessionId, {
        status: "completed",
        completed_at: "2026-09-23T12:00:00.000Z",
      });

      expect(mockGamificationProjection.markGamificationStale).toHaveBeenCalledWith(
        userId,
        true,
        expect.anything(),
      );
      expect(mockGamificationProjection.scheduleGamificationReconciliation).toHaveBeenCalledWith(
        userId,
        sessionId,
        true,
      );
    });

    it("publishes a session when completion makes it feed-visible", async () => {
      const inProgressSession: Session = {
        ...existingSession,
        status: "in_progress",
        visibility: "public",
        started_at: new Date().toISOString(),
      };

      const mockUpdated: SessionWithExercises = {
        ...inProgressSession,
        status: "completed",
        completed_at: new Date().toISOString(),
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(inProgressSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);
      mockPublicationService.reconcileSessionPublication.mockResolvedValue(null);

      await sessionsService.updateOne(userId, sessionId, { status: "completed" });

      expect(mockPublicationService.reconcileSessionPublication).toHaveBeenCalledWith(
        userId,
        sessionId,
        "completed",
        "public",
        expect.anything(),
      );
    });

    it("publishes a completed session when visibility changes to followers", async () => {
      const completedPrivateSession: Session = {
        ...existingSession,
        status: "completed",
        visibility: "private",
        completed_at: new Date().toISOString(),
        points: 100,
      };

      const mockUpdated: SessionWithExercises = {
        ...completedPrivateSession,
        visibility: "followers",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(completedPrivateSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);
      mockPublicationService.reconcileSessionPublication.mockResolvedValue(null);

      await sessionsService.updateOne(userId, sessionId, { visibility: "followers" });

      expect(mockPublicationService.reconcileSessionPublication).toHaveBeenCalledWith(
        userId,
        sessionId,
        "completed",
        "followers",
        expect.anything(),
      );
    });

    it("refuses sharing for a restricted account and changes nothing (FR-017)", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue({
        ...existingSession,
        visibility: "private",
      });
      mockDateOfBirth.mockResolvedValueOnce(null);

      await expect(
        sessionsService.updateOne(userId, sessionId, { visibility: "public" }),
      ).rejects.toMatchObject({ status: 403, code: AGE_RESTRICTED_CODE });
      expect(mockSessionsRepo.updateSession).not.toHaveBeenCalled();
      expect(mockPublicationService.reconcileSessionPublication).not.toHaveBeenCalled();
    });

    it("retires feed publication when a completed public session becomes private", async () => {
      const completedPublicSession: Session = {
        ...existingSession,
        status: "completed",
        visibility: "public",
        completed_at: new Date().toISOString(),
        points: 100,
      };

      const mockUpdated: SessionWithExercises = {
        ...completedPublicSession,
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(completedPublicSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);
      mockPublicationService.reconcileSessionPublication.mockResolvedValue(null);

      await sessionsService.updateOne(userId, sessionId, { visibility: "private" });

      expect(mockPublicationService.reconcileSessionPublication).toHaveBeenCalledWith(
        userId,
        sessionId,
        "completed",
        "private",
        expect.anything(),
      );
    });

    it("should validate calories as non-negative integer", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);

      await expect(sessionsService.updateOne(userId, sessionId, { calories: -1 })).rejects.toThrow(
        HttpError,
      );
    });

    it("should handle status transition to canceled", async () => {
      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        status: "canceled",
        deleted_at: new Date().toISOString(),
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      const result = await sessionsService.updateOne(userId, sessionId, { status: "canceled" });

      expect(result.status).toBe("canceled");
      expect(mockSessionsRepo.getSessionWithDetails).toHaveBeenCalledWith(
        sessionId,
        userId,
        { includeDeleted: true },
        expect.anything(),
      );
      // Canceling deletes the session and archives its saved workout (ADR-052).
      expect(mockWorkoutsRepo.archiveWorkoutsForSession).toHaveBeenCalledWith(
        sessionId,
        expect.anything(),
      );
    });

    it("should handle status transition to completed with existing completed_at", async () => {
      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        status: "completed",
        completed_at: "2024-01-01T00:00:00Z", // Already set
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      await sessionsService.updateOne(userId, sessionId, {
        status: "completed",
        completed_at: "2024-01-01T00:00:00Z",
      });

      expect(mockGamificationProjection.markGamificationStale).toHaveBeenCalledWith(
        userId,
        false,
        expect.anything(),
      );
      expect(mockGamificationProjection.scheduleGamificationReconciliation).toHaveBeenCalledWith(
        userId,
        sessionId,
        false,
      );
    });

    it("should handle status transition to in_progress with existing started_at", async () => {
      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        status: "in_progress",
        started_at: "2024-01-01T00:00:00Z", // Already set
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      const result = await sessionsService.updateOne(userId, sessionId, {
        status: "in_progress",
        started_at: "2024-01-01T00:00:00Z",
      });

      expect(result.status).toBe("in_progress");
    });

    it("should handle empty title and notes in update", async () => {
      const updateDto: UpdateSessionDTO = {
        title: "   ", // Whitespace only
        notes: "", // Empty string
      };

      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        title: null,
        notes: null,
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      const result = await sessionsService.updateOne(userId, sessionId, updateDto);

      expect(result.title).toBeNull();
      expect(result.notes).toBeNull();
    });

    it("should handle plan_id changes", async () => {
      const sessionWithPlan: Session = {
        ...existingSession,
        plan_id: "plan-1",
      };

      const mockUpdated: SessionWithExercises = {
        ...sessionWithPlan,
        plan_id: "plan-2",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(sessionWithPlan);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);
      mockPlansService.recomputeProgress.mockResolvedValue(undefined);

      await sessionsService.updateOne(userId, sessionId, { plan_id: "plan-2" });

      // Should recompute progress for both old and new plan
      expect(mockPlansService.recomputeProgress).toHaveBeenCalledWith(
        userId,
        "plan-1",
        expect.anything(),
      );
      expect(mockPlansService.recomputeProgress).toHaveBeenCalledWith(
        userId,
        "plan-2",
        expect.anything(),
      );
    });

    it("should refresh summary when exercises are touched", async () => {
      const updateDto: UpdateSessionDTO = {
        exercises: [
          {
            order: 1,
            exercise_id: "exercise-1",
          },
        ],
      };

      const mockUpdated: SessionWithExercises = {
        ...existingSession,
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.replaceSessionExercises.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);
      mockSessionsRepo.refreshSessionSummary.mockResolvedValue(undefined);

      await sessionsService.updateOne(userId, sessionId, updateDto);

      expect(mockSessionsRepo.refreshSessionSummary).toHaveBeenCalled();
    });

    it("does not rescore a completed session for metadata-only edits", async () => {
      const completedSession: Session = {
        ...existingSession,
        status: "completed",
        points: null, // Points are null
      };

      const mockUpdated: SessionWithExercises = {
        ...completedSession,
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(completedSession);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockUpdated);

      await sessionsService.updateOne(userId, sessionId, { title: "Updated" });

      expect(mockGamificationProjection.markGamificationStale).not.toHaveBeenCalled();
      expect(mockGamificationProjection.scheduleGamificationReconciliation).not.toHaveBeenCalled();
    });

    it("requires reopen before correcting a completed workout", async () => {
      const completedSession: Session = {
        ...existingSession,
        status: "completed",
        completed_at: new Date().toISOString(),
        points: 100,
      };
      mockSessionsRepo.getSessionById.mockResolvedValue(completedSession);

      await expect(
        sessionsService.updateOne(userId, sessionId, { planned_duration_min: 45 }),
      ).rejects.toThrow("Completed workout records must be reopened before correction.");
    });

    it("should handle update when affected rows is 0", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.updateSession.mockResolvedValue(0); // No rows affected

      await expect(
        sessionsService.updateOne(userId, sessionId, { title: "Updated" }),
      ).rejects.toThrow(HttpError);
      await expect(
        sessionsService.updateOne(userId, sessionId, { title: "Updated" }),
      ).rejects.toThrow("SESSION_NOT_FOUND");
    });
  });

  describe("reopenOne", () => {
    it("reopens a completed session and forces full gamification reconciliation", async () => {
      const completed: Session = {
        id: sessionId,
        owner_id: userId,
        title: "Recorded workout",
        planned_at: new Date().toISOString(),
        status: "completed",
        visibility: "private",
        completed_at: "2026-09-23T12:00:00.000Z",
        points: 120,
      };
      const reopened: SessionWithExercises = {
        ...completed,
        status: "in_progress",
        completed_at: null,
        points: null,
        gamification_rebuild_required: true,
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionById.mockResolvedValue(completed);
      mockSessionsRepo.updateSession.mockResolvedValue(1);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(reopened);

      const result = await sessionsService.reopenOne(userId, sessionId);

      expect(result.status).toBe("in_progress");
      expect(mockSessionsRepo.updateSession).toHaveBeenCalledWith(
        sessionId,
        userId,
        expect.objectContaining({
          status: "in_progress",
          completed_at: null,
          points: null,
          gamification_rebuild_required: true,
        }),
        expect.anything(),
      );
      expect(mockGamificationProjection.markGamificationStale).toHaveBeenCalledWith(
        userId,
        true,
        expect.anything(),
      );
      expect(mockGamificationProjection.scheduleGamificationReconciliation).toHaveBeenCalledWith(
        userId,
        undefined,
        true,
      );
    });

    it("rejects reopen for a session that is not completed", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue({
        id: sessionId,
        owner_id: userId,
        planned_at: new Date().toISOString(),
        status: "in_progress",
        visibility: "private",
      });

      await expect(sessionsService.reopenOne(userId, sessionId)).rejects.toThrow(
        "Only completed sessions can be reopened.",
      );
    });
  });

  describe("cloneOne", () => {
    const sourceSession: SessionWithExercises = {
      id: "source-123",
      owner_id: userId,
      title: "Source Session",
      planned_at: new Date().toISOString(),
      status: "planned",
      visibility: "private",
      exercises: [
        {
          id: "exercise-1",
          order_index: 1,
          exercise_id: "ex-1",
          notes: "Test exercise",
          planned: {
            sets: 3,
            reps: 10,
          },
        } as SessionExercise,
      ],
    } as SessionWithExercises;

    it("should clone a session with default settings", async () => {
      const cloneDto: CloneSessionDTO = {};

      const mockCloned: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Source Session",
        planned_at: sourceSession.planned_at,
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(sourceSession);
      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(mockCloned);

      const result = await sessionsService.cloneOne(userId, "source-123", cloneDto);

      expect(result).toEqual(mockCloned);
      expect(mockSessionsRepo.createSession).toHaveBeenCalled();
    });

    it("should clone with date offset", async () => {
      const cloneDto: CloneSessionDTO = {
        date_offset_days: 7,
      };

      const mockCloned: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Source Session",
        planned_at: new Date(
          new Date(sourceSession.planned_at).getTime() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(sourceSession);
      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(mockCloned);

      const result = await sessionsService.cloneOne(userId, "source-123", cloneDto);

      expect(result).toEqual(mockCloned);
    });

    it("should throw 404 when source session not found", async () => {
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(null);

      await expect(sessionsService.cloneOne(userId, "source-123", {})).rejects.toThrow(HttpError);
    });

    it("copies a shared workout as private and planless, and credits its source", async () => {
      const shared = {
        ...sourceSession,
        owner_id: "owner-1",
        plan_id: "owners-plan",
        visibility: "public",
        status: "completed",
      } as SessionWithExercises;
      mockSessionsRepo.getSessionWithDetails
        .mockResolvedValueOnce(shared)
        .mockResolvedValueOnce({ ...shared, id: sessionId, owner_id: userId, plan_id: null });

      await sessionsService.cloneOne(
        userId,
        "source-123",
        { include_actual: true, notes: null },
        { sharedSourceOwnerId: "owner-1" },
      );

      expect(mockSessionsRepo.getSessionWithDetails).toHaveBeenCalledWith("source-123", "owner-1");
      expect(mockSessionsRepo.createSession.mock.calls.at(-1)?.[0]).toMatchObject({
        owner_id: userId,
        status: "planned",
        visibility: "private",
        plan_id: null,
        notes: null,
        source_session_id: "source-123",
      });
    });

    it("reports a copy that can't be read back", async () => {
      mockSessionsRepo.getSessionWithDetails
        .mockResolvedValueOnce(sourceSession)
        .mockResolvedValueOnce(null as never);

      await expect(sessionsService.cloneOne(userId, "source-123", {})).rejects.toMatchObject({
        status: 500,
        code: "E.SESSION.CLONE_FAILED",
      });
    });
  });

  describe("applyRecurrence", () => {
    const sourceSession: SessionWithExercises = {
      id: "source-123",
      owner_id: userId,
      title: "Source Session",
      planned_at: new Date().toISOString(),
      planned_duration_min: 45,
      status: "planned",
      visibility: "private",
      exercises: [],
    } as SessionWithExercises;

    it("should create recurring sessions", async () => {
      const recurrenceDto: SessionRecurrenceDTO = {
        occurrences: 3,
        offset_days: 7,
      };

      const mockCloned: SessionWithExercises = {
        id: sessionId,
        owner_id: userId,
        title: "Source Session",
        planned_at: new Date().toISOString(),
        status: "planned",
        visibility: "private",
        exercises: [],
      } as SessionWithExercises;

      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(sourceSession);
      mockSessionsRepo.findOverlappingSessions.mockResolvedValue([]);
      mockSessionsRepo.createSession.mockResolvedValue(undefined);
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(mockCloned);
      mockSessionsRepo.refreshSessionSummary.mockResolvedValue(undefined);

      const result = await sessionsService.applyRecurrence(userId, "source-123", recurrenceDto);

      expect(result).toHaveLength(3);
      expect(mockSessionsRepo.createSession).toHaveBeenCalledTimes(3);
    });

    it("should validate occurrences range", async () => {
      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(sourceSession);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 0,
          offset_days: 7,
        }),
      ).rejects.toThrow(HttpError);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 53,
          offset_days: 7,
        }),
      ).rejects.toThrow(HttpError);
    });

    it("should validate offset_days range", async () => {
      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(sourceSession);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 3,
          offset_days: 0,
        }),
      ).rejects.toThrow(HttpError);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 3,
          offset_days: 181,
        }),
      ).rejects.toThrow(HttpError);
    });

    it("should throw error when source session is canceled", async () => {
      const canceledSession: SessionWithExercises = {
        ...sourceSession,
        status: "canceled",
      };

      // Clear any previous mock implementations
      mockSessionsRepo.getSessionWithDetails.mockReset();
      // Mock should return canceled session for the source check
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(canceledSession);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 3,
          offset_days: 7,
        }),
      ).rejects.toThrow("SESSION_INVALID_SOURCE");

      // Reset mocks for second call
      mockSessionsRepo.getSessionWithDetails.mockReset();
      mockSessionsRepo.getSessionWithDetails.mockResolvedValue(canceledSession);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 3,
          offset_days: 7,
        }),
      ).rejects.toThrow("SESSION_INVALID_SOURCE");
    });

    it("should throw error when conflicts exist", async () => {
      mockSessionsRepo.getSessionWithDetails.mockResolvedValueOnce(sourceSession);
      mockSessionsRepo.findOverlappingSessions.mockResolvedValue([
        { id: "busy", planned_at: "2024-01-01T00:30:00.000Z", planned_duration_min: 60 },
      ]);

      await expect(
        sessionsService.applyRecurrence(userId, "source-123", {
          occurrences: 3,
          offset_days: 7,
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: "E.SESSION.RECURRENCE_CONFLICT",
        details: { conflicts: ["2024-01-01T00:30:00.000Z"] },
      });
      // Every occurrence is checked with the source session's planned length.
      const [, windows] = mockSessionsRepo.findOverlappingSessions.mock.calls[0];
      expect(windows).toHaveLength(3);
      expect(windows.every((window) => window.durationMin === 45)).toBe(true);
    });
  });

  describe("cancelOne", () => {
    const existingSession: Session = {
      id: sessionId,
      owner_id: userId,
      title: "Test Session",
      planned_at: new Date().toISOString(),
      status: "planned",
      visibility: "private",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    it("should cancel a planned session", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue(existingSession);
      mockSessionsRepo.cancelSession.mockResolvedValue(1);
      mockSessionsRepo.refreshSessionSummary.mockResolvedValue(undefined);

      await sessionsService.cancelOne(userId, sessionId);

      expect(mockSessionsRepo.cancelSession).toHaveBeenCalledWith(
        sessionId,
        userId,
        expect.anything(),
      );
      expect(mockWorkoutsRepo.archiveWorkoutsForSession).toHaveBeenCalledWith(
        sessionId,
        expect.anything(),
      );
      expect(mockAuditUtil.insertAudit).toHaveBeenCalled();
    });

    it("should throw 404 when session not found", async () => {
      mockSessionsRepo.getSessionById.mockResolvedValue(null);

      await expect(sessionsService.cancelOne(userId, sessionId)).rejects.toThrow(HttpError);
    });

    it("should throw error when trying to cancel completed session", async () => {
      const completedSession: Session = {
        ...existingSession,
        status: "completed",
      };

      mockSessionsRepo.getSessionById.mockResolvedValue(completedSession);

      await expect(sessionsService.cancelOne(userId, sessionId)).rejects.toThrow(HttpError);
      await expect(sessionsService.cancelOne(userId, sessionId)).rejects.toThrow(
        "Completed sessions cannot be canceled",
      );
    });
  });
});
