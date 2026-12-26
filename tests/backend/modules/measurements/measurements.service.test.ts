import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

import {
  addMeasurementValue,
  createMeasurementAttribute,
  listMeasurementAttributesForUser,
  updateMeasurementVisibility,
} from "../../../../apps/backend/src/modules/measurements/measurements.service.js";
import {
  getAttributeById,
  getAttributeByKey,
  getAttributeByNormalizedKey,
  insertAttribute,
  insertAttributeValue,
  listAttributes,
  listLatestAttributeValues,
  listSelections,
  upsertSelection,
  withMeasurementTransaction,
} from "../../../../apps/backend/src/modules/measurements/measurements.repository.js";
import { upsertTranslation } from "../../../../apps/backend/src/modules/translations/translations.repository.js";
import { insertAudit } from "../../../../apps/backend/src/modules/common/audit.util.js";

jest.mock("../../../../apps/backend/src/modules/measurements/measurements.repository.js", () => ({
  getAttributeById: jest.fn(),
  getAttributeByKey: jest.fn(),
  getAttributeByNormalizedKey: jest.fn(),
  insertAttribute: jest.fn(),
  insertAttributeValue: jest.fn(),
  listAttributes: jest.fn(),
  listLatestAttributeValues: jest.fn(),
  listSelections: jest.fn(),
  upsertSelection: jest.fn(),
  withMeasurementTransaction: jest.fn(async (work: (trx: unknown) => Promise<unknown>) => work({})),
}));

jest.mock("../../../../apps/backend/src/modules/translations/translations.repository.js", () => ({
  upsertTranslation: jest.fn(),
}));

jest.mock("../../../../apps/backend/src/modules/common/audit.util.js", () => ({
  insertAudit: jest.fn(),
}));

describe("measurements service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(withMeasurementTransaction).mockImplementation(async (work) => work({} as never));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("returns visible attributes with derived ratio values", async () => {
    jest.mocked(listAttributes).mockResolvedValue([
      {
        id: "attr-1",
        key: "weight",
        normalized_key: "weight",
        label: "Weight",
        description: null,
        unit_type: "weight",
        granularity: "kg",
        measurement_system: "metric",
        min_value_metric: null,
        max_value_metric: null,
        min_value_imperial: null,
        max_value_imperial: null,
        is_default: false,
        derived_from_a_id: null,
        derived_from_b_id: null,
        derived_operator: null,
        created_at: "2025-01-01",
        updated_at: "2025-01-01",
      },
      {
        id: "attr-2",
        key: "ratio",
        normalized_key: "ratio",
        label: "Ratio",
        description: null,
        unit_type: "ratio",
        granularity: "ratio",
        measurement_system: "metric",
        min_value_metric: null,
        max_value_metric: null,
        min_value_imperial: null,
        max_value_imperial: null,
        is_default: true,
        derived_from_a_id: "attr-1",
        derived_from_b_id: "attr-3",
        derived_operator: "ratio",
        created_at: "2025-01-01",
        updated_at: "2025-01-01",
      },
      {
        id: "attr-hidden",
        key: "hidden",
        normalized_key: "hidden",
        label: "Hidden",
        description: null,
        unit_type: "count",
        granularity: "count",
        measurement_system: "metric",
        min_value_metric: null,
        max_value_metric: null,
        min_value_imperial: null,
        max_value_imperial: null,
        is_default: false,
        derived_from_a_id: null,
        derived_from_b_id: null,
        derived_operator: null,
        created_at: "2025-01-01",
        updated_at: "2025-01-01",
      },
    ]);
    jest.mocked(listLatestAttributeValues).mockResolvedValue([
      {
        id: "value-1",
        user_id: "user-1",
        attribute_id: "attr-1",
        value_number: 10,
        measured_at: "2025-02-01",
        created_at: "2025-02-01",
      },
      {
        id: "value-2",
        user_id: "user-1",
        attribute_id: "attr-3",
        value_number: 2,
        measured_at: "2025-02-05",
        created_at: "2025-02-05",
      },
    ]);
    jest
      .mocked(listSelections)
      .mockResolvedValue([
        { user_id: "user-1", attribute_id: "attr-1", is_visible: true, created_at: "2025-01-01" },
      ]);

    const result = await listMeasurementAttributesForUser("bio", "user-1");

    expect(result).toHaveLength(2);
    const ratio = result.find((item) => item.id === "attr-2");
    expect(ratio?.latestValue).toEqual({
      attributeId: "attr-2",
      valueNumber: 5,
      measuredAt: "2025-02-05",
    });
  });

  it("rejects invalid attribute creation requests", async () => {
    await expect(
      createMeasurementAttribute("bio", "user-1", {
        label: " ",
        unitType: "length",
        granularity: "cm",
        measurementSystem: "metric",
      }),
    ).rejects.toMatchObject({ code: "MEASUREMENT_LABEL_REQUIRED" });

    jest.mocked(getAttributeByNormalizedKey).mockResolvedValue({ id: "existing" } as never);

    await expect(
      createMeasurementAttribute("bio", "user-1", {
        label: "Height",
        unitType: "length",
        granularity: "cm",
        measurementSystem: "metric",
      }),
    ).rejects.toMatchObject({ code: "MEASUREMENT_DUPLICATE" });
  });

  it.each([
    ["a name", { label: "Weight (kg)" }],
    ["a given key", { label: "Load", key: "weight_kg" }],
  ])("rejects %s that leads to an existing key", async (_case, names) => {
    jest.mocked(getAttributeByNormalizedKey).mockResolvedValueOnce(null);
    jest.mocked(getAttributeByKey).mockResolvedValueOnce({ id: "weight" } as never);

    await expect(
      createMeasurementAttribute("bio", "user-1", {
        ...names,
        unitType: "weight",
        granularity: "kg",
        measurementSystem: "metric",
      }),
    ).rejects.toMatchObject({ status: 409, code: "MEASUREMENT_DUPLICATE" });
    expect(getAttributeByKey).toHaveBeenCalledWith("bio", "weight_kg", expect.anything());
    expect(insertAttribute).not.toHaveBeenCalled();
  });

  it("creates an attribute and upserts translations", async () => {
    jest.mocked(getAttributeByNormalizedKey).mockResolvedValue(null);
    jest.mocked(insertAttribute).mockResolvedValue("attr-1");
    jest.mocked(getAttributeById).mockResolvedValue({
      id: "attr-1",
      key: "height",
      normalized_key: "height",
      label: "Height",
      description: null,
      unit_type: "length",
      granularity: "cm",
      measurement_system: "metric",
      min_value_metric: 100,
      max_value_metric: 200,
      min_value_imperial: 39.37,
      max_value_imperial: 78.74,
      is_default: false,
      derived_from_a_id: null,
      derived_from_b_id: null,
      derived_operator: null,
      created_at: "2025-01-01",
      updated_at: "2025-01-01",
    });

    const created = await createMeasurementAttribute("bio", "user-1", {
      label: "Height",
      unitType: "length",
      granularity: "cm",
      measurementSystem: "metric",
      minValue: 100,
      maxValue: 200,
    });

    expect(created.id).toBe("attr-1");
    expect(insertAttribute).toHaveBeenCalledWith(
      "bio",
      expect.objectContaining({
        key: "height",
        normalized_key: "height",
        unit_type: "length",
        granularity: "cm",
        measurement_system: "metric",
        min_value_metric: 100,
        max_value_metric: 200,
        min_value_imperial: expect.closeTo(39.3701, 3),
        max_value_imperial: expect.closeTo(78.7402, 3),
      }),
      expect.anything(),
    );
    expect(upsertTranslation).toHaveBeenCalledWith(
      {
        namespace: "user_attributes",
        key_path: "user_attributes.height",
        language: "en",
        value: "Height",
      },
      expect.anything(),
    );
    expect(insertAudit).toHaveBeenCalledWith({
      actorUserId: "user-1",
      entityType: "measurement_attribute",
      action: "create",
      entityId: "attr-1",
      metadata: {
        category: "bio",
        key: "height",
        normalizedKey: "height",
        unitType: "length",
        granularity: "cm",
        measurementSystem: "metric",
      },
    });
  });

  it.each([
    ["weight", "kg", "metric", [20, 400], [20, 400], [44.0925, 881.849]],
    ["weight", "lb", "imperial", [44, 880], [19.9581, 399.161], [44, 880]],
    ["percentage", "percent", "metric", [1, 80], [1, 80], [1, 80]],
    ["count", "count", "imperial", [0, 100], [0, 100], [0, 100]],
  ] as const)(
    "keeps both ranges of one %s definition in %s (US-21.1-AC02)",
    async (unitType, granularity, measurementSystem, [minValue, maxValue], metric, imperial) => {
      jest.mocked(getAttributeByNormalizedKey).mockResolvedValue(null);
      jest.mocked(insertAttribute).mockResolvedValue("attr-1");
      jest.mocked(getAttributeById).mockResolvedValue({ id: "attr-1" } as never);
      jest.mocked(insertAttribute).mockClear();

      await createMeasurementAttribute("bio", "user-1", {
        label: "Range",
        unitType,
        granularity,
        measurementSystem,
        minValue,
        maxValue,
      });

      expect(insertAttribute).toHaveBeenCalledTimes(1);
      expect(jest.mocked(insertAttribute).mock.calls[0][1]).toMatchObject({
        min_value_metric: expect.closeTo(metric[0], 2),
        max_value_metric: expect.closeTo(metric[1], 2),
        min_value_imperial: expect.closeTo(imperial[0], 2),
        max_value_imperial: expect.closeTo(imperial[1], 2),
      });
    },
  );

  it("rejects derived measurements without valid sources", async () => {
    jest.mocked(getAttributeByNormalizedKey).mockResolvedValue(null);

    await expect(
      createMeasurementAttribute("bio", "user-1", {
        label: "ratio",
        unitType: "ratio",
        granularity: "ratio",
        measurementSystem: "metric",
        derivedOperator: "ratio",
        derivedFromAId: "a",
        derivedFromBId: "a",
      }),
    ).rejects.toMatchObject({ code: "MEASUREMENT_DERIVED_INVALID" });

    jest.mocked(getAttributeById).mockResolvedValueOnce(null);
    jest.mocked(getAttributeById).mockResolvedValueOnce({ id: "b" } as never);

    await expect(
      createMeasurementAttribute("bio", "user-1", {
        label: "ratio",
        unitType: "ratio",
        granularity: "ratio",
        measurementSystem: "metric",
        derivedOperator: "ratio",
        derivedFromAId: "a",
        derivedFromBId: "b",
      }),
    ).rejects.toMatchObject({ code: "MEASUREMENT_DERIVED_INVALID" });
  });

  it("rejects a source that is itself derived (US-21.4-AC01)", async () => {
    jest.mocked(getAttributeByNormalizedKey).mockResolvedValue(null);
    jest.mocked(getAttributeById).mockResolvedValueOnce({ id: "a" } as never);
    jest
      .mocked(getAttributeById)
      .mockResolvedValueOnce({ id: "b", derived_operator: "ratio" } as never);

    await expect(
      createMeasurementAttribute("bio", "user-1", {
        label: "ratio of a ratio",
        unitType: "ratio",
        granularity: "ratio",
        measurementSystem: "metric",
        derivedOperator: "ratio",
        derivedFromAId: "a",
        derivedFromBId: "b",
      }),
    ).rejects.toMatchObject({ code: "MEASUREMENT_DERIVED_INVALID" });
    expect(insertAttribute).not.toHaveBeenCalled();
  });

  it("adds measurement values with range validation", async () => {
    jest.mocked(getAttributeById).mockResolvedValueOnce(null);

    await expect(addMeasurementValue("bio", "user-1", "missing", 10)).rejects.toMatchObject({
      code: "MEASUREMENT_ATTRIBUTE_NOT_FOUND",
    });

    jest.mocked(getAttributeById).mockResolvedValueOnce({
      id: "derived",
      key: "ratio",
      normalized_key: "ratio",
      label: "Ratio",
      description: null,
      unit_type: "ratio",
      granularity: "ratio",
      measurement_system: "metric",
      min_value_metric: null,
      max_value_metric: null,
      min_value_imperial: null,
      max_value_imperial: null,
      is_default: false,
      derived_from_a_id: "a",
      derived_from_b_id: "b",
      derived_operator: "ratio",
      created_at: "2025-01-01",
      updated_at: "2025-01-01",
    });

    await expect(addMeasurementValue("bio", "user-1", "derived", 10)).rejects.toMatchObject({
      code: "MEASUREMENT_DERIVED_READONLY",
    });

    jest.mocked(getAttributeById).mockResolvedValueOnce({
      id: "range",
      key: "weight",
      normalized_key: "weight",
      label: "Weight",
      description: null,
      unit_type: "weight",
      granularity: "kg",
      measurement_system: "metric",
      min_value_metric: 5,
      max_value_metric: 15,
      min_value_imperial: null,
      max_value_imperial: null,
      is_default: false,
      derived_from_a_id: null,
      derived_from_b_id: null,
      derived_operator: null,
      created_at: "2025-01-01",
      updated_at: "2025-01-01",
    });

    jest
      .mocked(listSelections)
      .mockResolvedValue([
        { user_id: "user-1", attribute_id: "range", is_visible: true, created_at: "2025-01-01" },
      ]);

    await expect(addMeasurementValue("bio", "user-1", "range", 1)).rejects.toMatchObject({
      code: "MEASUREMENT_OUT_OF_RANGE",
    });

    jest.mocked(getAttributeById).mockResolvedValueOnce({
      id: "disabled",
      key: "disabled",
      normalized_key: "disabled",
      label: "Disabled",
      description: null,
      unit_type: "count",
      granularity: "count",
      measurement_system: "metric",
      min_value_metric: null,
      max_value_metric: null,
      min_value_imperial: null,
      max_value_imperial: null,
      is_default: false,
      derived_from_a_id: null,
      derived_from_b_id: null,
      derived_operator: null,
      created_at: "2025-01-01",
      updated_at: "2025-01-01",
    });
    jest.mocked(listSelections).mockResolvedValue([]);

    await expect(addMeasurementValue("bio", "user-1", "disabled", 10)).rejects.toMatchObject({
      code: "MEASUREMENT_NOT_ENABLED",
    });

    jest.useFakeTimers().setSystemTime(new Date("2025-03-01T10:00:00Z"));
    jest.mocked(getAttributeById).mockResolvedValueOnce({
      id: "ok",
      key: "weight",
      normalized_key: "weight",
      label: "Weight",
      description: null,
      unit_type: "weight",
      granularity: "kg",
      measurement_system: "metric",
      min_value_metric: 5,
      max_value_metric: 15,
      min_value_imperial: null,
      max_value_imperial: null,
      is_default: false,
      derived_from_a_id: null,
      derived_from_b_id: null,
      derived_operator: null,
      created_at: "2025-01-01",
      updated_at: "2025-01-01",
    });

    jest
      .mocked(listSelections)
      .mockResolvedValue([
        { user_id: "user-1", attribute_id: "ok", is_visible: true, created_at: "2025-01-01" },
      ]);

    const result = await addMeasurementValue("bio", "user-1", "ok", 10);

    expect(insertAttributeValue).toHaveBeenCalledWith("bio", "user-1", "ok", 10, undefined);
    expect(result).toEqual({
      attributeId: "ok",
      valueNumber: 10,
      measuredAt: "2025-03-01T10:00:00.000Z",
    });
  });

  it("updates measurement visibility", async () => {
    jest.mocked(getAttributeById).mockResolvedValueOnce(null);

    await expect(
      updateMeasurementVisibility("bio", "user-1", "missing", true),
    ).rejects.toMatchObject({ code: "MEASUREMENT_ATTRIBUTE_NOT_FOUND" });

    jest.mocked(getAttributeById).mockResolvedValueOnce({ id: "attr" } as never);

    await updateMeasurementVisibility("bio", "user-1", "attr", true);

    expect(upsertSelection).toHaveBeenCalledWith("bio", "user-1", "attr", true);
  });
});
