import type { Request, Response } from "express";
import * as controller from "../../../../apps/backend/src/modules/workouts/workouts.controller.js";
import * as service from "../../../../apps/backend/src/modules/workouts/workouts.service.js";
import * as idempotency from "../../../../apps/backend/src/modules/common/idempotency.helpers.js";
import type { WorkoutCard } from "../../../../apps/backend/src/modules/workouts/workouts.types.js";
import type { SessionWithExercises } from "../../../../apps/backend/src/modules/sessions/sessions.types.js";

jest.mock("../../../../apps/backend/src/modules/workouts/workouts.service.js");
jest.mock("../../../../apps/backend/src/modules/common/idempotency.helpers.js");

const mockedService = jest.mocked(service);
const mockedIdempotency = jest.mocked(idempotency);

const USER = "user-1";
const WORKOUT_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const card = { id: WORKOUT_ID, name: "Leg day" } as WorkoutCard;

function request(overrides: Partial<Request> = {}): Request {
  return {
    user: { sub: USER },
    body: {},
    query: {},
    params: {},
    headers: {},
    ...overrides,
  } as unknown as Request;
}

function response() {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
  return res as typeof res & Response;
}

describe("workouts controller (ADR-052)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedIdempotency.getIdempotencyKey.mockReturnValue(null);
    mockedIdempotency.handleIdempotentRequest.mockResolvedValue(false);
  });

  it("answers 401 without a signed-in user on every route", async () => {
    const handlers = [
      controller.saveWorkoutHandler,
      controller.listWorkoutsHandler,
      controller.getWorkoutHandler,
      controller.updateWorkoutHandler,
      controller.deleteWorkoutHandler,
      controller.planWorkoutHandler,
    ];
    for (const handler of handlers) {
      const res = response();
      await handler(request({ user: undefined }), res);
      expect(res.status).toHaveBeenCalledWith(401);
    }
    expect(mockedService.saveWorkout).not.toHaveBeenCalled();
  });

  describe("saveWorkoutHandler", () => {
    it("answers 201 for a new workout and 200 for one already saved", async () => {
      mockedService.saveWorkout.mockResolvedValueOnce({ workout: card, created: true });
      const created = response();
      await controller.saveWorkoutHandler(
        request({ body: { session_id: SESSION_ID, name: "Leg day" } }),
        created,
      );
      expect(mockedService.saveWorkout).toHaveBeenCalledWith(USER, {
        session_id: SESSION_ID,
        name: "Leg day",
      });
      expect(created.status).toHaveBeenCalledWith(201);
      expect(created.json).toHaveBeenCalledWith(card);

      mockedService.saveWorkout.mockResolvedValueOnce({ workout: card, created: false });
      const existing = response();
      await controller.saveWorkoutHandler(request({ body: { session_id: SESSION_ID } }), existing);
      expect(existing.status).toHaveBeenCalledWith(200);
    });

    it("hands the work to the idempotency layer when it takes the request", async () => {
      mockedService.saveWorkout.mockResolvedValue({ workout: card, created: true });
      mockedIdempotency.handleIdempotentRequest.mockImplementation(
        async (_req, _res, _user, _payload, run) => {
          expect(await run()).toEqual({ status: 201, body: card });
          return true;
        },
      );
      const res = response();

      await controller.saveWorkoutHandler(request({ body: { session_id: SESSION_ID } }), res);

      expect(mockedService.saveWorkout).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    });

    it("answers 400 for an invalid body", async () => {
      const res = response();
      await controller.saveWorkoutHandler(request({ body: { session_id: "nope" } }), res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedService.saveWorkout).not.toHaveBeenCalled();
    });
  });

  describe("listWorkoutsHandler", () => {
    it("passes the scope and page, with defaults", async () => {
      const list = { data: [card], total: 1, limit: 20, offset: 0 };
      mockedService.listWorkouts.mockResolvedValue(list);
      const res = response();

      await controller.listWorkoutsHandler(request({ query: { scope: "public" } }), res);

      expect(mockedService.listWorkouts).toHaveBeenCalledWith(USER, "public", 20, 0);
      expect(res.json).toHaveBeenCalledWith(list);
    });

    it("answers 400 for an unknown scope or a page beyond the limit", async () => {
      for (const query of [{ scope: "everyone" }, { scope: "mine", limit: "500" }]) {
        const res = response();
        await controller.listWorkoutsHandler(request({ query }), res);
        expect(res.status).toHaveBeenCalledWith(400);
      }
      expect(mockedService.listWorkouts).not.toHaveBeenCalled();
    });
  });

  it("returns one workout's details", async () => {
    mockedService.getWorkout.mockResolvedValue({ ...card, exercises: [], blocks: [] } as never);
    const res = response();
    await controller.getWorkoutHandler(request({ params: { id: WORKOUT_ID } }), res);
    expect(mockedService.getWorkout).toHaveBeenCalledWith(USER, WORKOUT_ID);
    expect(res.json).toHaveBeenCalled();
  });

  describe("updateWorkoutHandler", () => {
    it("renames or shares the workout", async () => {
      mockedService.renameOrShareWorkout.mockResolvedValue(card);
      const res = response();
      await controller.updateWorkoutHandler(
        request({ params: { id: WORKOUT_ID }, body: { visibility: "public" } }),
        res,
      );
      expect(mockedService.renameOrShareWorkout).toHaveBeenCalledWith(USER, WORKOUT_ID, {
        visibility: "public",
      });
      expect(res.json).toHaveBeenCalledWith(card);
    });

    it("answers 400 for an empty change", async () => {
      const res = response();
      await controller.updateWorkoutHandler(request({ params: { id: WORKOUT_ID }, body: {} }), res);
      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  it("removes a workout with 204", async () => {
    mockedService.removeWorkout.mockResolvedValue(undefined);
    const res = response();
    await controller.deleteWorkoutHandler(request({ params: { id: WORKOUT_ID } }), res);
    expect(mockedService.removeWorkout).toHaveBeenCalledWith(USER, WORKOUT_ID);
    expect(res.status).toHaveBeenCalledWith(204);
  });

  describe("planWorkoutHandler", () => {
    const planned = { id: "planned-1" } as SessionWithExercises;

    it("plans the workout and answers 201", async () => {
      mockedService.planWorkout.mockResolvedValue(planned);
      const res = response();
      await controller.planWorkoutHandler(
        request({ params: { id: WORKOUT_ID }, body: { planned_at: "2026-12-10T07:30:00.000Z" } }),
        res,
      );
      expect(mockedService.planWorkout).toHaveBeenCalledWith(
        USER,
        WORKOUT_ID,
        "2026-12-10T07:30:00.000Z",
      );
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(planned);
    });

    it("keys idempotency on the workout and time", async () => {
      mockedService.planWorkout.mockResolvedValue(planned);
      mockedIdempotency.handleIdempotentRequest.mockImplementation(
        async (_req, _res, _user, payload, run) => {
          expect(payload).toEqual({
            workout_id: WORKOUT_ID,
            planned_at: "2026-12-10T07:30:00.000Z",
          });
          expect(await run()).toEqual({ status: 201, body: planned });
          return true;
        },
      );
      const res = response();
      await controller.planWorkoutHandler(
        request({ params: { id: WORKOUT_ID }, body: { planned_at: "2026-12-10T07:30:00.000Z" } }),
        res,
      );
      expect(res.status).not.toHaveBeenCalled();
    });

    it("answers 400 without a valid time", async () => {
      const res = response();
      await controller.planWorkoutHandler(
        request({ params: { id: WORKOUT_ID }, body: { planned_at: "tomorrow" } }),
        res,
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockedService.planWorkout).not.toHaveBeenCalled();
    });
  });
});
