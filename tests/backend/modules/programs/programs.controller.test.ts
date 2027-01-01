import type { Request, Response } from "express";
import * as controller from "../../../../apps/backend/src/modules/programs/programs.controller.js";
import * as service from "../../../../apps/backend/src/modules/programs/programs.service.js";
import * as idempotency from "../../../../apps/backend/src/modules/common/idempotency.helpers.js";
import type { ProgramDetail } from "../../../../apps/backend/src/modules/programs/programs.types.js";
import { programVariant } from "../../test-helpers/programs.js";

jest.mock("../../../../apps/backend/src/modules/programs/programs.service.js");
jest.mock("../../../../apps/backend/src/modules/common/idempotency.helpers.js");

const mockedService = jest.mocked(service);
const mockedIdempotency = jest.mocked(idempotency);

const USER = "user-1";
const PROGRAM_ID = "11111111-1111-4111-8111-111111111111";
const WORKOUT_ID = "22222222-2222-4222-8222-222222222222";
const program = { id: PROGRAM_ID, name: "Marathon" } as ProgramDetail;
const body = { name: "Marathon", type: "duration", variants: [programVariant(WORKOUT_ID)] };

function request(overrides: Partial<Request> = {}): Request {
  return {
    user: { sub: USER },
    body: {},
    query: {},
    params: { id: PROGRAM_ID, workoutId: WORKOUT_ID },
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

describe("programs controller (ADR-081)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedIdempotency.getIdempotencyKey.mockReturnValue(null);
    mockedIdempotency.handleIdempotentRequest.mockResolvedValue(false);
  });

  it("refuses every route without a signed-in user", async () => {
    for (const handler of Object.values(controller)) {
      await expect(handler(request({ user: undefined }), response())).rejects.toMatchObject({
        status: 401,
      });
    }
  });

  it("creates a program with 201, once per idempotency key", async () => {
    mockedService.createProgram.mockResolvedValue(program);
    const res = response();
    await controller.createProgramHandler(request({ body }), res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(program);

    mockedIdempotency.handleIdempotentRequest.mockResolvedValue(true);
    const replayed = response();
    await controller.createProgramHandler(request({ body }), replayed);
    expect(replayed.status).not.toHaveBeenCalled();
    expect(mockedService.createProgram).toHaveBeenCalledTimes(1);
  });

  it("answers 400 to malformed input", async () => {
    const calls: Array<[typeof controller.createProgramHandler, Partial<Request>]> = [
      [controller.createProgramHandler, { body: undefined }],
      [controller.createProgramHandler, { body: { ...body, type: "rotation" } }],
      [controller.createProgramHandler, { body: { ...body, visibility: "public" } }],
      [controller.updateProgramHandler, { body: undefined }],
      [controller.updateProgramHandler, { body: { type: "duration" } }],
      [controller.listProgramsHandler, { query: { scope: "everyone" } }],
    ];
    for (const [handler, overrides] of calls) {
      const res = response();
      await handler(request(overrides), res);
      expect(res.status).toHaveBeenCalledWith(400);
    }
  });

  it("lists, reads, changes and archives", async () => {
    mockedService.getProgram.mockResolvedValue(program);
    mockedService.editProgram.mockResolvedValue(program);

    await controller.listProgramsHandler(request({ query: { scope: "mine" } }), response());
    expect(mockedService.listPrograms).toHaveBeenCalledWith(USER, "mine", 20, 0);

    const read = response();
    await controller.getProgramHandler(request(), read);
    expect(read.json).toHaveBeenCalledWith(program);

    await controller.getProgramWorkoutHandler(request(), response());
    expect(mockedService.getProgramWorkout).toHaveBeenCalledWith(USER, PROGRAM_ID, WORKOUT_ID);

    // An empty description clears it.
    await controller.updateProgramHandler(request({ body: { description: " " } }), response());
    expect(mockedService.editProgram).toHaveBeenCalledWith(USER, PROGRAM_ID, { description: null });

    const removed = response();
    await controller.deleteProgramHandler(request(), removed);
    expect(removed.status).toHaveBeenCalledWith(204);
  });
});
