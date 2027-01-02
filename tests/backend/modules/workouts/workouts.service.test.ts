import * as workoutsService from "../../../../apps/backend/src/modules/workouts/workouts.service.js";
import * as profileRepository from "../../../../apps/backend/src/modules/users/users.profile.repository.js";
import { AGE_RESTRICTED_CODE } from "../../../../apps/backend/src/modules/users/users.age-policy.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "../../test-helpers/age.js";
import * as workoutsRepository from "../../../../apps/backend/src/modules/workouts/workouts.repository.js";
import * as sessionsRepository from "../../../../apps/backend/src/modules/sessions/sessions.repository.js";
import * as cloneService from "../../../../apps/backend/src/modules/sessions/sessions.clone.service.js";
import * as auditUtil from "../../../../apps/backend/src/modules/common/audit.util.js";
import type { WorkoutCardRow } from "../../../../apps/backend/src/modules/workouts/workouts.repository.js";
import type {
  Session,
  SessionWithExercises,
} from "../../../../apps/backend/src/modules/sessions/sessions.types.js";

jest.mock("../../../../apps/backend/src/modules/workouts/workouts.repository.js");
jest.mock("../../../../apps/backend/src/modules/sessions/sessions.repository.js");
jest.mock("../../../../apps/backend/src/modules/sessions/sessions.clone.service.js");
jest.mock("../../../../apps/backend/src/modules/common/audit.util.js");

const repo = jest.mocked(workoutsRepository);
const sessions = jest.mocked(sessionsRepository);
const clone = jest.mocked(cloneService);
const audit = jest.mocked(auditUtil);

const OWNER = "owner-1";
const OTHER = "other-1";

const cardRow = (overrides: Partial<WorkoutCardRow> = {}): WorkoutCardRow => ({
  id: "workout-1",
  owner_id: OWNER,
  source_session_id: "session-1",
  name: "Leg day",
  visibility: "private",
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-02T10:00:00.000Z",
  archived_at: null,
  owner_username: "owner",
  owner_display_name: "Owner",
  planned_duration_min: 60,
  exercise_count: "2",
  type_codes: ["strength"],
  ...overrides,
});

const session = (overrides: Partial<Session> = {}): Session =>
  ({
    id: "session-1",
    owner_id: OWNER,
    title: "  Leg day  ",
    planned_at: "2026-12-05T08:00:00.000Z",
    planned_duration_min: 60,
    status: "planned",
    visibility: "private",
    ...overrides,
  }) as Session;

const templateRow = { id: "workout-1", name: "Leg day" } as Awaited<
  ReturnType<typeof workoutsRepository.insertWorkout>
>;

// FR-017: these suites run as an adult unless a test says otherwise.
const mockDateOfBirth = jest.spyOn(profileRepository, "getDateOfBirth");
describe("workouts service (ADR-052)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDateOfBirth.mockResolvedValue(ADULT_TEST_DATE_OF_BIRTH);
    audit.insertAudit.mockResolvedValue(undefined);
  });

  describe("saveWorkout", () => {
    beforeEach(() => {
      sessions.getSessionById.mockResolvedValue(session());
      repo.countSessionExercises.mockResolvedValue(2);
      repo.findActiveWorkoutBySource.mockResolvedValue(undefined);
      repo.insertWorkout.mockResolvedValue(templateRow);
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
    });

    it("saves a private workout named after the trimmed session title", async () => {
      const result = await workoutsService.saveWorkout(OWNER, { session_id: "session-1" });

      expect(result.created).toBe(true);
      expect(result.workout).toEqual({
        id: "workout-1",
        name: "Leg day",
        description: null,
        visibility: "private",
        owner: { id: OWNER, username: "owner", displayName: "Owner" },
        isOwner: true,
        plannedDurationMin: 60,
        exerciseCount: 2,
        typeCodes: ["strength"],
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-02T10:00:00.000Z",
      });
      expect(repo.insertWorkout).toHaveBeenCalledWith(
        expect.objectContaining({
          owner_id: OWNER,
          source_session_id: "session-1",
          name: "Leg day",
          visibility: "private",
        }),
      );
      expect(audit.insertAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: "workout.save", entityId: "workout-1" }),
      );
    });

    it("prefers the given name", async () => {
      await workoutsService.saveWorkout(OWNER, { session_id: "session-1", name: "Heavy legs" });
      expect(repo.insertWorkout).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Heavy legs" }),
      );
    });

    it("returns the workout already saved from the session", async () => {
      repo.findActiveWorkoutBySource.mockResolvedValue(templateRow);

      const result = await workoutsService.saveWorkout(OWNER, { session_id: "session-1" });

      expect(result.created).toBe(false);
      expect(repo.insertWorkout).not.toHaveBeenCalled();
    });

    it("refuses a session that is not the athlete's", async () => {
      sessions.getSessionById.mockResolvedValue(undefined);
      await expect(
        workoutsService.saveWorkout(OTHER, { session_id: "session-1" }),
      ).rejects.toMatchObject({ status: 404, code: "E.SESSION.NOT_FOUND" });
    });

    it("refuses a session without exercises", async () => {
      repo.countSessionExercises.mockResolvedValue(0);
      await expect(
        workoutsService.saveWorkout(OWNER, { session_id: "session-1" }),
      ).rejects.toMatchObject({ status: 422, code: "E.WORKOUT.NO_EXERCISES" });
    });

    it("needs a usable name when the session has no title", async () => {
      sessions.getSessionById.mockResolvedValue(session({ title: " a " }));
      await expect(
        workoutsService.saveWorkout(OWNER, { session_id: "session-1" }),
      ).rejects.toMatchObject({ status: 422, code: "E.WORKOUT.NAME_REQUIRED" });

      sessions.getSessionById.mockResolvedValue(session({ title: null }));
      await expect(
        workoutsService.saveWorkout(OWNER, { session_id: "session-1" }),
      ).rejects.toMatchObject({ code: "E.WORKOUT.NAME_REQUIRED" });
    });

    it("returns the winner when two saves of one session race", async () => {
      repo.insertWorkout.mockRejectedValue(Object.assign(new Error("dup"), { code: "23505" }));
      repo.findActiveWorkoutBySource
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(templateRow);

      const result = await workoutsService.saveWorkout(OWNER, { session_id: "session-1" });

      expect(result.created).toBe(false);
      expect(audit.insertAudit).not.toHaveBeenCalled();
    });

    it("rethrows other insert failures", async () => {
      repo.insertWorkout.mockRejectedValue(new Error("offline"));
      await expect(workoutsService.saveWorkout(OWNER, { session_id: "session-1" })).rejects.toThrow(
        "offline",
      );

      repo.insertWorkout.mockRejectedValue("not an error object");
      await expect(workoutsService.saveWorkout(OWNER, { session_id: "session-1" })).rejects.toBe(
        "not an error object",
      );
    });
  });

  describe("listWorkouts", () => {
    it("maps rows to cards for the viewer", async () => {
      repo.listWorkoutCards.mockResolvedValue({
        rows: [cardRow({ owner_id: OTHER, type_codes: null, exercise_count: 3 })],
        total: 1,
      });

      const result = await workoutsService.listWorkouts(OWNER, "public", 20, 0);

      expect(repo.listWorkoutCards).toHaveBeenCalledWith(OWNER, "public", 20, 0);
      expect(result).toMatchObject({ total: 1, limit: 20, offset: 0 });
      expect(result.data[0]).toMatchObject({ isOwner: false, typeCodes: [], exerciseCount: 3 });
    });
  });

  describe("getWorkout", () => {
    it("returns the planned structure in order, without what was done", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
      sessions.getSessionWithDetails.mockResolvedValue({
        ...session(),
        notes: "private cue",
        blocks: [],
        exercises: [
          {
            id: "se-2",
            session_id: "session-1",
            exercise_id: null,
            exercise_name: "Free move",
            order_index: 2,
            status: "planned",
            source: "prescribed",
            block_id: null,
            sets: [],
          },
          {
            id: "se-1",
            session_id: "session-1",
            exercise_id: "squat",
            exercise_name: "Back squat",
            order_index: 1,
            status: "completed",
            source: "prescribed",
            block_id: null,
            sets: [
              {
                id: "set-2",
                order_index: 2,
                status: "completed",
                source: "prescribed",
                planned: { reps: 5 },
                reps: 4,
              },
              {
                id: "set-1",
                order_index: 1,
                status: "completed",
                source: "prescribed",
                planned: null,
                reps: 6,
              },
            ],
          },
        ],
      } as unknown as SessionWithExercises);
      repo.findExerciseTypeCodes.mockResolvedValue(new Map([["squat", "strength"]]));

      const detail = await workoutsService.getWorkout(OWNER, "workout-1");

      expect(sessions.getSessionWithDetails).toHaveBeenCalledWith("session-1", OWNER);
      expect(repo.findExerciseTypeCodes).toHaveBeenCalledWith(["squat"]);
      expect(detail.exercises).toEqual([
        {
          order: 1,
          exerciseId: "squat",
          name: "Back squat",
          typeCode: "strength",
          blockId: null,
          distanceProfile: null,
          measure: null,
          sets: [
            { order: 1, planned: null },
            { order: 2, planned: { reps: 5 } },
          ],
        },
        {
          order: 2,
          exerciseId: null,
          name: "Free move",
          typeCode: null,
          blockId: null,
          distanceProfile: null,
          measure: null,
          sets: [],
        },
      ]);
      expect(JSON.stringify(detail)).not.toContain("private cue");
    });

    it("is not found when hidden or when its session is gone", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(undefined);
      await expect(workoutsService.getWorkout(OTHER, "workout-1")).rejects.toMatchObject({
        status: 404,
        code: "E.WORKOUT.NOT_FOUND",
      });

      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
      sessions.getSessionWithDetails.mockResolvedValue(undefined);
      await expect(workoutsService.getWorkout(OWNER, "workout-1")).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  describe("renameOrShareWorkout", () => {
    it("lets the owner change the name and visibility", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow({ visibility: "public" }));
      repo.updateWorkout.mockResolvedValue(templateRow);

      const card = await workoutsService.renameOrShareWorkout(OWNER, "workout-1", {
        visibility: "public",
      });

      expect(repo.updateWorkout).toHaveBeenCalledWith("workout-1", OWNER, { visibility: "public" });
      expect(card.visibility).toBe("public");
      expect(audit.insertAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: "workout.update" }),
      );
    });

    it("refuses sharing publicly for a restricted account and changes nothing (FR-017)", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
      mockDateOfBirth.mockResolvedValueOnce(null);
      await expect(
        workoutsService.renameOrShareWorkout(OWNER, "workout-1", { visibility: "public" }),
      ).rejects.toMatchObject({ status: 403, code: AGE_RESTRICTED_CODE });
      expect(repo.updateWorkout).not.toHaveBeenCalled();
      expect(audit.insertAudit).not.toHaveBeenCalled();
    });

    it("lets a restricted account rename without reading its date of birth", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
      repo.updateWorkout.mockResolvedValue(templateRow);
      await workoutsService.renameOrShareWorkout(OWNER, "workout-1", { name: "Renamed" });
      expect(repo.updateWorkout).toHaveBeenCalledWith("workout-1", OWNER, { name: "Renamed" });
      expect(mockDateOfBirth).not.toHaveBeenCalled();
    });

    it("hides another athlete's public workout from changes", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow({ visibility: "public" }));
      await expect(
        workoutsService.renameOrShareWorkout(OTHER, "workout-1", { name: "Mine now" }),
      ).rejects.toMatchObject({ status: 404 });
      expect(repo.updateWorkout).not.toHaveBeenCalled();
    });

    it("is not found when the update matched nothing", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
      repo.updateWorkout.mockResolvedValue(undefined);
      await expect(
        workoutsService.renameOrShareWorkout(OWNER, "workout-1", { name: "Gone" }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe("removeWorkout", () => {
    it("archives the owner's workout", async () => {
      repo.archiveWorkout.mockResolvedValue(1);
      await workoutsService.removeWorkout(OWNER, "workout-1");
      expect(repo.archiveWorkout).toHaveBeenCalledWith("workout-1", OWNER);
      expect(audit.insertAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: "workout.archive" }),
      );
    });

    it("is not found for anyone else", async () => {
      repo.archiveWorkout.mockResolvedValue(0);
      await expect(workoutsService.removeWorkout(OTHER, "workout-1")).rejects.toMatchObject({
        status: 404,
      });
    });
  });

  describe("planWorkout", () => {
    const planned = { id: "planned-1" } as SessionWithExercises;

    beforeEach(() => {
      sessions.findOverlappingSessions.mockResolvedValue([]);
      clone.cloneOne.mockResolvedValue(planned);
    });

    it("plans one's own workout as a private copy linked to it", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());

      const result = await workoutsService.planWorkout(OWNER, "workout-1", "2026-12-10T07:30:00Z");

      expect(result).toBe(planned);
      expect(sessions.findOverlappingSessions).toHaveBeenCalledWith(OWNER, [
        { start: "2026-12-10T07:30:00.000Z", durationMin: 60 },
      ]);
      expect(clone.cloneOne).toHaveBeenCalledWith(
        OWNER,
        "session-1",
        {
          planned_at: "2026-12-10T07:30:00.000Z",
          title: "Leg day",
          plan_id: null,
          visibility: "private",
          recurrence_rule: null,
          include_actual: false,
        },
        {
          sharedSourceOwnerId: undefined,
          templateId: "workout-1",
          workoutSavedAt: "2026-12-01T10:00:00.000Z",
        },
      );
    });

    it("plans another athlete's public workout without their notes", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow({ visibility: "public" }));

      await workoutsService.planWorkout(OTHER, "workout-1", "2026-12-10T07:30:00Z");

      expect(clone.cloneOne).toHaveBeenCalledWith(
        OTHER,
        "session-1",
        expect.objectContaining({ notes: null }),
        {
          sharedSourceOwnerId: OWNER,
          templateId: "workout-1",
          workoutSavedAt: "2026-12-01T10:00:00.000Z",
        },
      );
    });

    it("refuses an overlapping time and a hidden workout", async () => {
      repo.findVisibleWorkoutCard.mockResolvedValue(cardRow());
      sessions.findOverlappingSessions.mockResolvedValue([
        { id: "busy-1" } as Awaited<
          ReturnType<typeof sessionsRepository.findOverlappingSessions>
        >[number],
      ]);
      await expect(
        workoutsService.planWorkout(OWNER, "workout-1", "2026-12-10T07:30:00Z"),
      ).rejects.toMatchObject({
        status: 422,
        code: "E.SESSION.SCHEDULE_CONFLICT",
        details: { conflictingSessionIds: ["busy-1"] },
      });
      expect(clone.cloneOne).not.toHaveBeenCalled();

      repo.findVisibleWorkoutCard.mockResolvedValue(undefined);
      await expect(
        workoutsService.planWorkout(OTHER, "workout-1", "2026-12-10T07:30:00Z"),
      ).rejects.toMatchObject({ status: 404 });
    });
  });
});
