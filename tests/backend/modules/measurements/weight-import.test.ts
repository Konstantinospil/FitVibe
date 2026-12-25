import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { db } from "../../../../apps/backend/src/db/connection.js";
import { findOpenConsent } from "../../../../apps/backend/src/modules/consent/tracking-consent.repository.js";
import * as repo from "../../../../apps/backend/src/modules/measurements/measurements.repository.js";
import {
  parseWeightFile,
  WEIGHT_IMPORT_LIMITS,
} from "../../../../apps/backend/src/modules/measurements/weight-import.parser.js";
import { importWeights } from "../../../../apps/backend/src/modules/measurements/weight-import.service.js";

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: Object.assign(jest.fn(), { raw: jest.fn(), transaction: jest.fn() }),
}));
jest.mock("../../../../apps/backend/src/modules/users/users.age-policy.js");
jest.mock("../../../../apps/backend/src/modules/consent/tracking-consent.repository.js");
jest.mock("../../../../apps/backend/src/modules/measurements/measurements.repository.js", () => ({
  ...jest.requireActual<typeof repo>(
    "../../../../apps/backend/src/modules/measurements/measurements.repository.js",
  ),
  getAttributeByNormalizedKey: jest.fn(),
  listSelections: jest.fn(),
}));

const OPTIONS = { unit: "kg", today: "2026-12-24", minKg: 20, maxKg: 400 } as const;
const parse = (content: string, unit: "kg" | "lb" = "kg") =>
  parseWeightFile(content, { ...OPTIONS, unit });

describe("weight file (US-25.2-AC01)", () => {
  it("finds the columns in any order, next to others, whatever their case", () => {
    expect(parse('\uFEFFNote,Weight,DATE\r\n"slept, ""well""",80.5,2026-12-01\r\n').rows).toEqual([
      { day: "2026-12-01", kg: 80.5 },
    ]);
  });

  it("reads a comma as a decimal sign only when semicolons separate", () => {
    expect(parse("date;weight\n2026-12-01;80,5").rows).toEqual([{ day: "2026-12-01", kg: 80.5 }]);
    expect(parse('date,weight\n2026-12-01,"80,5"').errors).toEqual([
      { line: 2, reason: "not_a_number" },
    ]);
  });

  it("converts pounds before checking the limits", () => {
    expect(parse("date,weight\n2026-12-01,200", "lb").rows[0].kg).toBeCloseTo(90.7185, 4);
    expect(parse("date,weight\n2026-12-01,900", "lb").errors[0].reason).toBe("out_of_range");
  });

  it("names line and reason of every bad row and keeps the good ones", () => {
    const file = [
      "date,weight",
      "2026-12-01,80",
      "",
      "2026-12-02,",
      "01.12.2026,80",
      "2026-12-25,80",
      "2026-12-01,81",
      "2026-12-03,-80",
      "2026-12-04,19",
    ].join("\n");
    expect(parse(file)).toEqual({
      rows: [{ day: "2026-12-01", kg: 80 }],
      errors: [
        { line: 4, reason: "missing_value" },
        { line: 5, reason: "invalid_date" },
        { line: 6, reason: "future_date" },
        { line: 7, reason: "duplicate_date" },
        { line: 8, reason: "not_a_number" },
        { line: 9, reason: "out_of_range" },
      ],
    });
  });

  it.each([
    ["without a weight column", "date,kg\n2026-12-01,80", "WEIGHT_IMPORT_COLUMNS"],
    ["without rows", "date,weight\n\n", "WEIGHT_IMPORT_EMPTY"],
    [
      "with too many rows",
      `date,weight${"\n2026-12-01,80".repeat(WEIGHT_IMPORT_LIMITS.maxRows + 1)}`,
      "WEIGHT_IMPORT_TOO_LONG",
    ],
  ])("refuses a file %s", (_case, content, code) => {
    expect(() => parse(content)).toThrow(expect.objectContaining({ code }));
  });
});

describe("weight import (US-25.2-AC02)", () => {
  const attribute = { id: "weight", is_default: true, min_value_metric: 20, max_value_metric: 400 };
  const recorded = (...days: string[]) => ({ rows: days.map((day) => ({ day })) });
  const input = {
    content: "date,weight\n2026-01-01,80\n2026-01-02,81\nbad,82",
    unit: "kg",
    timeZone: "Europe/Berlin",
  } as const;
  const raw = jest.mocked(db.raw);

  beforeEach(() => {
    jest
      .mocked(repo.getAttributeByNormalizedKey)
      .mockResolvedValue(
        attribute as unknown as Awaited<ReturnType<typeof repo.getAttributeByNormalizedKey>>,
      );
    jest.mocked(repo.listSelections).mockResolvedValue([]);
    raw.mockResolvedValue(recorded("2026-01-01") as never);
    jest.mocked(findOpenConsent).mockResolvedValue(new Date());
  });

  it.each([false, true])("reads no file without consent (save: %s)", async (save) => {
    jest.mocked(findOpenConsent).mockResolvedValue(undefined);
    await expect(importWeights("user-1", input, save)).rejects.toMatchObject({
      status: 403,
      code: "E.CONSENT.REQUIRED",
    });
    expect(raw).not.toHaveBeenCalled();
  });

  it("previews without opening a transaction", async () => {
    const transaction = jest.mocked(db.transaction);
    expect(await importWeights("user-1", input, false)).toEqual({
      ready: 1,
      alreadyRecorded: 1,
      errors: [{ line: 4, reason: "invalid_date" }],
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("saves only days without a weight, and nothing the second time", async () => {
    const trxRaw = jest.fn<(sql: string, bindings: unknown[]) => Promise<unknown>>();
    const locked = { where: () => ({ forUpdate: () => ({ first: () => Promise.resolve({}) }) }) };
    const trx = Object.assign(() => locked, { raw: trxRaw });
    jest
      .mocked(db.transaction)
      .mockImplementation(((work: (trx: unknown) => unknown) => work(trx)) as never);

    trxRaw.mockResolvedValueOnce(recorded("2026-01-01"));
    expect((await importWeights("user-1", input, true)).ready).toBe(1);
    expect(trxRaw.mock.calls[1][1]).toEqual([
      "user-1",
      "weight",
      "Europe/Berlin",
      ["2026-01-02"],
      [81],
    ]);

    trxRaw.mockClear();
    trxRaw.mockResolvedValueOnce(recorded("2026-01-01", "2026-01-02"));
    expect(await importWeights("user-1", input, true)).toMatchObject({
      ready: 0,
      alreadyRecorded: 2,
    });
    expect(trxRaw).toHaveBeenCalledTimes(1);
  });

  it("explains a bad file and a measurement that is turned off", async () => {
    await expect(
      importWeights("user-1", { ...input, content: "a,b" }, false),
    ).rejects.toMatchObject({ status: 400, code: "WEIGHT_IMPORT_COLUMNS" });
    jest
      .mocked(repo.listSelections)
      .mockResolvedValue([{ attribute_id: "weight", is_visible: false }] as unknown as Awaited<
        ReturnType<typeof repo.listSelections>
      >);
    await expect(importWeights("user-1", input, false)).rejects.toMatchObject({
      status: 403,
      code: "MEASUREMENT_NOT_ENABLED",
    });
  });
});
