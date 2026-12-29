import type { Request, Response } from "express";
import { enforceMinimumAge } from "../../../../apps/backend/src/modules/auth/minimum-age.guard.js";
import { belowMinimumAge } from "../../../../apps/backend/src/modules/users/users.age-policy.js";

jest.mock("../../../../apps/backend/src/modules/users/users.age-policy.js");

const run = async (method: string, path: string) => {
  const next = jest.fn();
  await enforceMinimumAge(
    { method, originalUrl: `/api/v1${path}?x=1`, user: { sub: "u1" } } as unknown as Request,
    {} as Response,
    next,
  );
  return (next.mock.calls[0] as [{ code?: string } | undefined])[0]?.code;
};

describe("enforceMinimumAge (ADR-080)", () => {
  beforeEach(() => jest.mocked(belowMinimumAge).mockResolvedValue(16));

  it.each([
    ["GET", "/sessions"],
    ["DELETE", "/sessions/1"],
    ["POST", "/auth/logout"],
    ["POST", "/users/change-password"],
    ["POST", "/feed/users/someone/block"],
    ["POST", "/feed/comments/1/report"],
    ["POST", "/contact"],
  ])("leaves %s %s open while an account is paused", async (method, path) => {
    expect(await run(method, path)).toBeUndefined();
  });

  it.each([
    ["POST", "/sessions"],
    ["PATCH", "/users/me"],
    ["POST", "/feed/item/1/comments"],
    ["POST", "/contact/messages/1/read"],
  ])("refuses %s %s", async (method, path) => {
    expect(await run(method, path)).toBe("E.USER.BELOW_MINIMUM_AGE");
  });

  it("changes nothing for an account that is old enough", async () => {
    jest.mocked(belowMinimumAge).mockResolvedValue(null);
    expect(await run("POST", "/sessions")).toBeUndefined();
  });
});
