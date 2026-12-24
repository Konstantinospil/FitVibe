import { describe, expect, it, jest } from "@jest/globals";
import * as controller from "../../../../apps/backend/src/modules/fasts/fasts.controller.js";
import * as service from "../../../../apps/backend/src/modules/fasts/fasts.service.js";
import { athleteRequest, responseDouble } from "../../test-helpers/http-doubles.js";

jest.mock("../../../../apps/backend/src/modules/fasts/fasts.service.js");

const mockService = jest.mocked(service);
const ID = "11111111-1111-4111-8111-111111111111";
const START = "2026-12-24T08:00:00.000Z";
const fast: service.Fast = { id: ID, startedAt: START, endedAt: null, remindAt: START };
const invalid = { status: 400, code: "FAST_INVALID" };

describe("fasts controller", () => {
  it("starts a fast with 201, with or without a start time", async () => {
    mockService.startFast.mockResolvedValue(fast);
    const res = responseDouble();
    await controller.startFastHandler(athleteRequest("user-1"), res);
    await controller.startFastHandler(
      athleteRequest("user-1", { body: { startedAt: START } }),
      res,
    );
    expect(mockService.startFast.mock.calls).toEqual([
      ["user-1", undefined],
      ["user-1", START],
    ]);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ fast });
  });

  it("passes on corrections, the end and the deletion of one fast", async () => {
    mockService.correctFast.mockResolvedValue(fast);
    mockService.endFast.mockResolvedValue(fast);
    const res = responseDouble();
    const params = { id: ID };
    await controller.updateFastHandler(
      athleteRequest("user-1", { params, body: { endedAt: START } }),
      res,
    );
    expect(mockService.correctFast).toHaveBeenCalledWith("user-1", ID, { endedAt: START });
    await controller.endFastHandler(athleteRequest("user-1", { params }), res);
    expect(mockService.endFast).toHaveBeenCalledWith("user-1", ID);
    await controller.deleteFastHandler(athleteRequest("user-1", { params }), res);
    expect(mockService.removeFast).toHaveBeenCalledWith("user-1", ID);
    expect(res.status).toHaveBeenLastCalledWith(204);
  });

  it.each([
    ["no time at all", {}],
    ["a time without a zone", { startedAt: "2026-12-24T08:00:00" }],
    ["an unknown field", { startedAt: START, goalHours: 16 }],
  ])("refuses a correction with %s", async (_case, body) => {
    await expect(
      controller.updateFastHandler(
        athleteRequest("user-1", { params: { id: ID }, body }),
        responseDouble(),
      ),
    ).rejects.toMatchObject(invalid);
    expect(mockService.correctFast).not.toHaveBeenCalled();
  });

  it("refuses an id that isn't one", async () => {
    await expect(
      controller.endFastHandler(
        athleteRequest("user-1", { params: { id: "latest" } }),
        responseDouble(),
      ),
    ).rejects.toMatchObject(invalid);
  });

  it("lists with defaults and refuses a page that is too large", async () => {
    const res = responseDouble();
    mockService.getRunningFast.mockResolvedValue(null);
    await controller.getRunningFastHandler(athleteRequest("user-1"), res);
    expect(res.json).toHaveBeenCalledWith({ fast: null });
    await controller.listFastsHandler(athleteRequest("user-1"), res);
    expect(mockService.listFasts).toHaveBeenCalledWith("user-1", { limit: 10, offset: 0 });
    await expect(
      controller.listFastsHandler(athleteRequest("user-1", { query: { limit: "51" } }), res),
    ).rejects.toMatchObject(invalid);
  });

  it("reads a range of at most 62 days", async () => {
    mockService.fastsInRange.mockResolvedValue([fast]);
    const res = responseDouble();
    const to = "2027-01-24T08:00:00.000Z";
    await controller.listFastsInRangeHandler(
      athleteRequest("user-1", { query: { from: START, to } }),
      res,
    );
    expect(res.json).toHaveBeenCalledWith({ fasts: [fast] });
    await expect(
      controller.listFastsInRangeHandler(
        athleteRequest("user-1", { query: { from: START, to: "2027-12-24T08:00:00.000Z" } }),
        res,
      ),
    ).rejects.toMatchObject(invalid);
  });
});
