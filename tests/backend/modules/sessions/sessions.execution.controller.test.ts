import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { handleIdempotentRequest } from "../../../../apps/backend/src/modules/common/idempotency.helpers.js";
import * as controller from "../../../../apps/backend/src/modules/sessions/sessions.controller.js";
import * as execution from "../../../../apps/backend/src/modules/sessions/sessions.execution.service.js";
import { athleteRequest, responseDouble } from "../../test-helpers/http-doubles.js";

jest.mock("../../../../apps/backend/src/modules/sessions/sessions.execution.service.js");
jest.mock("../../../../apps/backend/src/modules/common/idempotency.helpers.js");

const SESSION = "11111111-1111-4111-8111-111111111111";
const CHILD = "22222222-2222-4222-8222-222222222222";
const EXERCISE = "33333333-3333-4333-8333-333333333333";
const params = { id: SESSION, setId: CHILD, exerciseId: CHILD };
const session = { id: SESSION } as Awaited<ReturnType<typeof execution.pauseSession>>;
const mocked = jest.mocked(execution);

type Handler = (req: Request, res: Response) => Promise<void>;

describe("live workout commands (ADR-043)", () => {
  beforeEach(() => {
    jest.mocked(handleIdempotentRequest).mockResolvedValue(false);
    for (const command of [
      mocked.pauseSession,
      mocked.resumeSession,
      mocked.restartSetTimer,
      mocked.recordSet,
      mocked.addSet,
      mocked.addExercise,
      mocked.skipExercise,
    ]) {
      (command as jest.Mock<() => Promise<typeof session>>).mockResolvedValue(session);
    }
  });

  it.each<[string, Handler, unknown, () => jest.Mock, unknown[], number]>([
    ["pause", controller.pauseSessionHandler, undefined, () => mocked.pauseSession, [], 200],
    ["resume", controller.resumeSessionHandler, undefined, () => mocked.resumeSession, [], 200],
    [
      "restart the set timer",
      controller.restartSetTimerHandler,
      undefined,
      () => mocked.restartSetTimer,
      [],
      200,
    ],
    [
      "record a set",
      controller.recordSetHandler,
      { status: "completed", reps: 5 },
      () => mocked.recordSet,
      [CHILD, { status: "completed", reps: 5 }],
      200,
    ],
    [
      "add a set",
      controller.addSetHandler,
      { planned: { reps: 5 } },
      () => mocked.addSet,
      [CHILD, { planned: { reps: 5 } }],
      201,
    ],
    [
      "add an exercise",
      controller.addExerciseHandler,
      { exercise_id: EXERCISE },
      () => mocked.addExercise,
      [{ exercise_id: EXERCISE, position: "end" }],
      201,
    ],
    [
      "skip an exercise",
      controller.skipExerciseHandler,
      undefined,
      () => mocked.skipExercise,
      [CHILD],
      200,
    ],
  ])("%s returns the whole session", async (_name, handler, body, command, args, status) => {
    const res = responseDouble();
    await handler(athleteRequest("user-1", { params, body }), res);
    expect(command()).toHaveBeenCalledWith("user-1", SESSION, ...args);
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith(session);
  });

  it("refuses a result it doesn't know and an anonymous request", async () => {
    const res = responseDouble();
    await controller.recordSetHandler(
      athleteRequest("user-1", { params, body: { status: "failed" } }),
      res,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    await controller.pauseSessionHandler({ params, headers: {} } as unknown as Request, res);
    expect(res.status).toHaveBeenLastCalledWith(401);
    expect(mocked.recordSet).not.toHaveBeenCalled();
    expect(mocked.pauseSession).not.toHaveBeenCalled();
  });

  it("runs an addition once: a repeated request is answered from the first", async () => {
    jest.mocked(handleIdempotentRequest).mockResolvedValue(true);
    await controller.addSetHandler(
      athleteRequest("user-1", { params, body: {} }),
      responseDouble(),
    );
    expect(mocked.addSet).not.toHaveBeenCalled();
  });
});
