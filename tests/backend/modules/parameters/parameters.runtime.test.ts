import {
  getParameter,
  loadParameters,
  parameterValuesAt,
  startParameterRefresh,
} from "../../../../apps/backend/src/modules/parameters/parameters.runtime.js";
import {
  listParameterVersions,
  type ParameterVersionRow,
} from "../../../../apps/backend/src/modules/parameters/parameters.repository.js";
import { logger } from "../../../../apps/backend/src/config/logger.js";

jest.mock("../../../../apps/backend/src/modules/parameters/parameters.repository.js", () => ({
  listParameterVersions: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/config/logger.js", () => ({
  logger: { error: jest.fn(), info: jest.fn(), warn: jest.fn() },
}));

const NOW = new Date("2027-01-10T12:00:00.000Z");
const row = (value: number, effectiveAt: string, canceled = false): ParameterVersionRow => ({
  id: effectiveAt,
  change_id: effectiveAt,
  parameter_key: "backup_erasure_days",
  value,
  effective_at: new Date(effectiveAt),
  created_at: new Date("2027-01-01T00:00:00.000Z"),
  created_by: null,
  reason: "Test",
  canceled_at: canceled ? NOW : null,
});
const list = jest.mocked(listParameterVersions);

describe("parameters in memory", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("uses the latest started version, and neither a planned nor a canceled one", () => {
    const rows = [
      row(20, "2027-01-02T00:00:00.000Z"),
      row(25, "2027-01-03T00:00:00.000Z"),
      row(5, "2027-01-04T00:00:00.000Z", true),
      row(60, "2027-02-01T00:00:00.000Z"),
    ];
    expect(parameterValuesAt(rows, NOW).backup_erasure_days).toBe(25);
    expect(parameterValuesAt(rows, new Date("2027-02-01T00:00:00.000Z"))).toMatchObject({
      backup_erasure_days: 60,
    });
  });

  it("has the starting values without a version, and ignores a key it doesn't know", () => {
    const unknown = { ...row(1, "2027-01-02T00:00:00.000Z"), parameter_key: "removed_later" };
    expect(parameterValuesAt([unknown], NOW)).toEqual(parameterValuesAt([], NOW));
  });

  it("refreshes by itself and keeps the last known values when the database is away", async () => {
    jest.useFakeTimers({ now: NOW });
    list.mockResolvedValueOnce([row(20, "2027-01-02T00:00:00.000Z")]);
    await startParameterRefresh();
    expect(getParameter("backup_erasure_days")).toBe(20);

    list.mockRejectedValueOnce(new Error("connection lost"));
    await jest.advanceTimersByTimeAsync(30_000);
    expect(getParameter("backup_erasure_days")).toBe(20);
    expect(logger.error).toHaveBeenCalledTimes(1);

    list.mockResolvedValue([row(30, "2027-01-02T00:00:00.000Z")]);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(getParameter("backup_erasure_days")).toBe(30);

    jest.clearAllTimers();
    list.mockResolvedValue([]);
    await loadParameters();
  });
});
