import jwt from "jsonwebtoken";
import { env, RSA_KEYS } from "../../../../apps/backend/src/config/env.js";
import {
  accessTokenTtlForRole,
  signAccess,
  signRefresh,
  verifyAccess,
  verifyRefresh,
} from "../../../../apps/backend/src/modules/auth/auth.session-tokens.js";

// Test ownership: #557; backend-jest; privileged access-token policy.
describe("role-specific access-token lifetime (#557)", () => {
  const memberTtl = env.ACCESS_TOKEN_TTL;
  const privilegedTtl = Math.max(1, Math.min(300, Math.floor(memberTtl / 2)));

  it.each(["athlete", "member"])("keeps %s at the configured member TTL", (role) => {
    expect(accessTokenTtlForRole(role)).toBe(memberTtl);
  });

  it.each(["admin", "superadmin"])("caps %s below the member TTL", (role) => {
    expect(accessTokenTtlForRole(role)).toBe(privilegedTtl);
    expect(accessTokenTtlForRole(role)).toBeLessThan(memberTtl);
    expect(accessTokenTtlForRole(role)).toBeLessThanOrEqual(300);
  });

  it.each(["athlete", "admin", "superadmin"])(
    "signs %s JWTs with the corresponding expiry",
    (role) => {
      const token = signAccess({ sub: "user-1", sid: "session-1", role, mfa: role !== "athlete" });
      const verified = verifyAccess(token);
      expect(verified.role).toBe(role);
      expect(verified.exp! - verified.iat!).toBe(accessTokenTtlForRole(role));
      expect(jwt.verify(token, RSA_KEYS.publicKey, { algorithms: ["RS256"] })).toMatchObject({
        sub: "user-1",
        sid: "session-1",
        role,
      });
    },
  );
});

describe("token type, issuer and audience (#789, ADR-089)", () => {
  const session = { sub: "user-1", sid: "session-1" };
  const sign = (claims: object, options: jwt.SignOptions = {}): string =>
    jwt.sign(claims, RSA_KEYS.privateKey, { algorithm: "RS256", expiresIn: 60, ...options });

  it("names type, issuer and audience in both kinds of token", () => {
    const claims = { iss: "fitvibe", aud: "fitvibe-api" };
    expect(verifyAccess(signAccess({ ...session, role: "athlete" }))).toMatchObject({
      ...claims,
      typ: "access",
    });
    expect(verifyRefresh(signRefresh(session))).toMatchObject({ ...claims, typ: "refresh" });
  });

  it("refuses each kind of token in place of the other", () => {
    expect(() => verifyAccess(signRefresh(session))).toThrow("Unexpected token type");
    expect(() => verifyRefresh(signAccess({ ...session, role: "athlete" }))).toThrow(
      "Unexpected token type",
    );
  });

  it.each([
    { issuer: "someone-else", audience: "fitvibe-api" },
    { issuer: "fitvibe", audience: "another-api" },
    { issuer: "fitvibe" },
    { audience: "fitvibe-api" },
  ])("refuses tokens signed with %j", (options) => {
    expect(() => verifyAccess(sign({ ...session, typ: "access" }, options))).toThrow();
    expect(() => verifyRefresh(sign({ ...session, typ: "refresh" }, options))).toThrow();
  });

  it("accepts a refresh token from before the change, but no access token", () => {
    expect(verifyRefresh(sign({ ...session, typ: "refresh" }))).toMatchObject(session);
    expect(() => verifyAccess(sign({ ...session, role: "athlete" }))).toThrow();
  });
});
