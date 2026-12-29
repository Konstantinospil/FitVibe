import {
  cancelParameterChange,
  changeParameters,
  getParameterOverview,
} from "../../../../apps/backend/src/modules/parameters/parameters.service.js";
import {
  cancelScheduledChange,
  insertParameterVersions,
  listParameterVersions,
  type ParameterVersionRow,
} from "../../../../apps/backend/src/modules/parameters/parameters.repository.js";
import { assertFreshPrivilegedTotp } from "../../../../apps/backend/src/modules/admin/superadmin.service.js";

const mockAudit = jest.fn();
const mockProfiles = jest.fn();

jest.mock("../../../../apps/backend/src/db/connection.js", () => ({
  db: Object.assign(() => ({ whereIn: () => ({ select: mockProfiles }) }), {
    transaction: (work: (trx: unknown) => Promise<unknown>) => work(() => ({ insert: mockAudit })),
  }),
}));
jest.mock("../../../../apps/backend/src/modules/admin/superadmin.service.js", () => ({
  assertFreshPrivilegedTotp: jest.fn(),
}));
jest.mock("../../../../apps/backend/src/modules/parameters/parameters.repository.js", () => ({
  cancelScheduledChange: jest.fn(),
  insertParameterVersions: jest.fn(),
  listParameterVersions: jest.fn(),
  lockParameters: jest.fn(),
}));

const DAY_MS = 86_400_000;
const OFFICER = { userId: "officer", totpCode: "123456", requestId: "request-1" };
let stored: ParameterVersionRow[];

const version = (key: string, value: string | number, startsIn: number): ParameterVersionRow => ({
  id: `${key}-${startsIn}`,
  change_id: `change-${key}`,
  parameter_key: key,
  value,
  effective_at: new Date(Date.now() + startsIn),
  created_at: new Date(Date.now() - DAY_MS),
  created_by: "officer",
  reason: "Test",
  canceled_at: null,
});
const change = (changes: Record<string, unknown>, effectiveAt?: string) =>
  changeParameters({ changes, reason: "Advice", effectiveAt }, OFFICER);

describe("changing parameters", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    stored = [];
    mockProfiles.mockResolvedValue([{ user_id: "officer", alias: "nora" }]);
    jest
      .mocked(listParameterVersions)
      .mockImplementation(async () =>
        [...stored].sort((a, b) => a.effective_at.getTime() - b.effective_at.getTime()),
      );
    jest.mocked(insertParameterVersions).mockImplementation(async (rows) => {
      stored.push(...rows.map((row) => ({ ...row, id: row.parameter_key, canceled_at: null })));
    });
  });

  it("saves only what differs and records old and new value", async () => {
    const { changeId } = await change({ backup_erasure_days: 30, adult_age_years: 18 });
    expect(stored.map(({ parameter_key }) => parameter_key)).toEqual(["backup_erasure_days"]);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_user_id: "officer",
        entity_id: changeId,
        request_id: "request-1",
        metadata: expect.objectContaining({
          reason: "Advice",
          changes: [{ key: "backup_erasure_days", oldValue: 14, newValue: 30 }],
        }) as unknown,
      }),
    );
  });

  it.each([
    [{ nothing: 1 }, "PARAMETER_UNKNOWN"],
    [{ min_account_age_years: 12 }, "PARAMETER_INVALID"],
    [{ legal_email: "no address" }, "PARAMETER_INVALID"],
    [{}, "PARAMETER_CHANGES_REQUIRED"],
  ])("refuses %j before it uses up a code", async (changes, code) => {
    await expect(change(changes)).rejects.toMatchObject({ code });
    expect(assertFreshPrivilegedTotp).not.toHaveBeenCalled();
  });

  it("refuses values that already apply, and a start in the past", async () => {
    await expect(change({ backup_erasure_days: 14 })).rejects.toMatchObject({
      code: "PARAMETER_UNCHANGED",
    });
    await expect(
      change({ backup_erasure_days: 20 }, new Date(Date.now() - DAY_MS).toISOString()),
    ).rejects.toMatchObject({ code: "PARAMETER_START_IN_PAST" });
    expect(insertParameterVersions).not.toHaveBeenCalled();
  });

  it("refuses a value that fits now but not after a planned change", async () => {
    stored = [
      version("tracking_consent_age_years", 16, -DAY_MS),
      version("tracking_consent_age_years", 14, DAY_MS),
    ];
    await expect(change({ min_account_age_years: 15 })).rejects.toMatchObject({
      code: "PARAMETER_CONFLICT",
    });
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it("cancels a planned change once", async () => {
    jest.mocked(cancelScheduledChange).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    await cancelParameterChange("change-1", OFFICER);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "parameter_change_canceled", entity_id: "change-1" }),
    );
    await expect(cancelParameterChange("change-1", OFFICER)).rejects.toMatchObject({
      code: "PARAMETER_CHANGE_NOT_FOUND",
    });
  });

  it("lists the changes, the latest start first, with their author and state", async () => {
    stored = [
      { ...version("adult_age_years", 21, -DAY_MS), created_by: null },
      { ...version("ended_session_days", 40, DAY_MS / 2), canceled_at: new Date() },
      version("backup_erasure_days", 30, DAY_MS),
    ];
    const { parameters, changes } = await getParameterOverview();
    expect(changes.map(({ key, status, createdBy }) => [key, status, createdBy])).toEqual([
      ["backup_erasure_days", "scheduled", "nora"],
      ["ended_session_days", "canceled", "nora"],
      ["adult_age_years", "applied", null],
    ]);
    const value = (wanted: string) => parameters.find(({ key }) => key === wanted)?.value;
    expect([value("adult_age_years"), value("backup_erasure_days")]).toEqual([21, 14]);
  });
});
