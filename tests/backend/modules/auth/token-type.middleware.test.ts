import type { Request, Response } from "express";
import { authenticateAccessToken } from "../../../../apps/backend/src/modules/auth/auth.middleware.js";
import { signRefresh } from "../../../../apps/backend/src/modules/auth/auth.session-tokens.js";
import { isSessionActiveForUser } from "../../../../apps/backend/src/modules/auth/auth.state.repository.js";

jest.mock("../../../../apps/backend/src/modules/auth/auth.state.repository.js", () => ({
  isSessionActiveForUser: jest.fn().mockResolvedValue(true),
}));
jest.mock("../../../../apps/backend/src/modules/auth/administrator-mfa.guard.js", () => ({
  enforceAdministratorMfa: jest.fn(),
}));

describe("protected routes (#789)", () => {
  it("refuse a refresh token of an active session with 401", async () => {
    const token = signRefresh({ sub: "user-1", sid: "session-1" });
    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    const next = jest.fn();

    await authenticateAccessToken(req, {} as Response, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 401 }));
    expect(req.user).toBeUndefined();
    expect(isSessionActiveForUser).not.toHaveBeenCalled();
  });
});
