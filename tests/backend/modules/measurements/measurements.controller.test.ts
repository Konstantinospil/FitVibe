import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Request, Response } from "express";

import {
  addBioValue,
  addPerfValue,
  createBioAttribute,
  createPerfAttribute,
  listBioAttributes,
  listBioValues,
  listPerfAttributes,
  listPerfValues,
  listValuesInRange,
  updateBioVisibility,
  updatePerfVisibility,
} from "../../../../apps/backend/src/modules/measurements/measurements.controller.js";
import {
  addMeasurementValue,
  createMeasurementAttribute,
  listMeasurementAttributesForUser,
  listMeasurementHistory,
  listMeasurementsInRange,
  updateMeasurementVisibility,
} from "../../../../apps/backend/src/modules/measurements/measurements.service.js";

jest.mock("../../../../apps/backend/src/modules/measurements/measurements.service.js", () => ({
  addMeasurementValue: jest.fn(),
  createMeasurementAttribute: jest.fn(),
  listMeasurementAttributesForUser: jest.fn(),
  listMeasurementHistory: jest.fn(),
  listMeasurementsInRange: jest.fn(),
  updateMeasurementVisibility: jest.fn(),
}));

const ATTRIBUTE_ID = "3f0c1f5e-7a53-4a3e-9d62-5f3d9f6a1b2c";

const createResponse = () => {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  } as unknown as Response;
  return res;
};

describe("measurements controller", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns 401 when listing attributes without user", async () => {
    const req = { user: undefined, query: {} } as Request;
    const res = createResponse();

    await listBioAttributes(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Unauthorized" });
  });

  it("validates list query params", async () => {
    const req = {
      user: { sub: "user-1" },
      query: { lang: "x" },
    } as unknown as Request;
    const res = createResponse();

    await listBioAttributes(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("lists attributes for a user", async () => {
    jest.mocked(listMeasurementAttributesForUser).mockResolvedValue([]);
    const req = {
      user: { sub: "user-1" },
      query: { q: "search", includeHidden: "true", lang: "en" },
    } as unknown as Request;
    const res = createResponse();

    await listBioAttributes(req, res);

    expect(listMeasurementAttributesForUser).toHaveBeenCalledWith("bio", "user-1", {
      q: "search",
      includeHidden: true,
      lang: "en",
    });
    expect(res.json).toHaveBeenCalledWith({ attributes: [] });
  });

  it("creates an attribute when payload is valid", async () => {
    const req = {
      user: { sub: "user-1" },
      body: {
        label: "Height",
        unitType: "length",
        granularity: "cm",
        measurementSystem: "metric",
      },
    } as Request;
    const res = createResponse();

    jest.mocked(createMeasurementAttribute).mockResolvedValue({ id: "attr-1" } as never);

    await createBioAttribute(req, res);

    expect(createMeasurementAttribute).toHaveBeenCalledWith("bio", "user-1", {
      key: undefined,
      label: "Height",
      description: null,
      unitType: "length",
      granularity: "cm",
      measurementSystem: "metric",
      minValue: undefined,
      maxValue: undefined,
      derivedFromAId: undefined,
      derivedFromBId: undefined,
      derivedOperator: undefined,
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ attribute: { id: "attr-1" } });
  });

  it("validates attribute payloads", async () => {
    const req = { user: { sub: "user-1" }, body: { label: "" } } as Request;
    const res = createResponse();

    await createBioAttribute(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("adds a measurement value", async () => {
    const req = {
      user: { sub: "user-1" },
      params: { attributeId: ATTRIBUTE_ID },
      body: { valueNumber: 10 },
    } as unknown as Request;
    const res = createResponse();

    jest
      .mocked(addMeasurementValue)
      .mockResolvedValue({ attributeId: ATTRIBUTE_ID, valueNumber: 10, measuredAt: "now" });

    await addBioValue(req, res);

    expect(addMeasurementValue).toHaveBeenCalledWith("bio", "user-1", ATTRIBUTE_ID, 10, undefined);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      latestValue: { attributeId: ATTRIBUTE_ID, valueNumber: 10, measuredAt: "now" },
    });
  });

  it("validates add value requests", async () => {
    const res = createResponse();

    await addBioValue({ user: undefined } as Request, res);
    expect(res.status).toHaveBeenCalledWith(401);

    await addBioValue({ user: { sub: "user-1" }, params: {} } as Request, res);
    expect(res.status).toHaveBeenCalledWith(400);

    await addBioValue(
      { user: { sub: "user-1" }, params: { attributeId: ATTRIBUTE_ID }, body: {} } as Request,
      res,
    );
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it("updates visibility", async () => {
    const req = {
      user: { sub: "user-1" },
      params: { attributeId: ATTRIBUTE_ID },
      body: { isVisible: true },
    } as unknown as Request;
    const res = createResponse();

    await updateBioVisibility(req, res);

    expect(updateMeasurementVisibility).toHaveBeenCalledWith("bio", "user-1", ATTRIBUTE_ID, true);
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it("validates visibility updates", async () => {
    const res = createResponse();

    await updateBioVisibility({ user: undefined } as Request, res);
    expect(res.status).toHaveBeenCalledWith(401);

    await updateBioVisibility({ user: { sub: "user-1" }, params: {} } as Request, res);
    expect(res.status).toHaveBeenCalledWith(400);

    await updateBioVisibility(
      { user: { sub: "user-1" }, params: { attributeId: ATTRIBUTE_ID }, body: {} } as Request,
      res,
    );
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it.each([
    ["recording a value", addBioValue],
    ["reading the history", listBioValues],
    ["changing visibility", updateBioVisibility],
  ])("refuses a malformed measurement ID when %s", async (_action, handler) => {
    const res = createResponse();

    await handler(
      {
        user: { sub: "user-1" },
        params: { attributeId: "not-a-uuid" },
        query: {},
        body: { valueNumber: 10, isVisible: true },
      } as unknown as Request,
      res,
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(addMeasurementValue).not.toHaveBeenCalled();
    expect(listMeasurementHistory).not.toHaveBeenCalled();
    expect(updateMeasurementVisibility).not.toHaveBeenCalled();
  });

  it("keeps performance measurements apart from body measurements", async () => {
    const request = (parts: object) =>
      ({
        user: { sub: "user-1" },
        params: { attributeId: ATTRIBUTE_ID },
        query: {},
        ...parts,
      }) as unknown as Request;
    const res = createResponse();

    await listPerfAttributes(request({}), res);
    expect(listMeasurementAttributesForUser).toHaveBeenCalledWith(
      "perf",
      "user-1",
      expect.anything(),
    );
    await listPerfValues(request({ query: { limit: "5" } }), res);
    expect(listMeasurementHistory).toHaveBeenCalledWith("perf", "user-1", ATTRIBUTE_ID, 5);
    await addPerfValue(request({ body: { valueNumber: 250 } }), res);
    expect(addMeasurementValue).toHaveBeenCalledWith(
      "perf",
      "user-1",
      ATTRIBUTE_ID,
      250,
      undefined,
    );
    await updatePerfVisibility(request({ body: { isVisible: false } }), res);
    expect(updateMeasurementVisibility).toHaveBeenCalledWith("perf", "user-1", ATTRIBUTE_ID, false);
    await createPerfAttribute(request({ body: {} }), res);
    expect(res.status).toHaveBeenLastCalledWith(400);
    expect(createMeasurementAttribute).not.toHaveBeenCalled();
  });

  it("lists what was recorded in a range and refuses one that is too long", async () => {
    const from = "2026-12-01T00:00:00Z";
    const range = (to: string) =>
      ({ user: { sub: "user-1" }, query: { from, to, lang: "de" } }) as unknown as Request;
    const res = createResponse();
    jest.mocked(listMeasurementsInRange).mockResolvedValue([]);

    const to = "2026-12-31T00:00:00Z";
    await listValuesInRange(range(to), res);
    expect(listMeasurementsInRange).toHaveBeenCalledWith("user-1", { from, to }, "de");
    expect(res.json).toHaveBeenCalledWith({ values: [] });
    await expect(listValuesInRange(range("2027-12-31T00:00:00Z"), res)).rejects.toMatchObject({
      status: 400,
      code: "INVALID_RANGE",
    });
  });
});
