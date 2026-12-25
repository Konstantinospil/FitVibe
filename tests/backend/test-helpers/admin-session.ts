import { expect } from "@jest/globals";
import { v4 as uuidv4 } from "uuid";
import bcrypt from "bcryptjs";
import request from "supertest";
import type { Express } from "express";
import { authenticator } from "@otplib/preset-default";
import { createUser } from "../../../apps/backend/src/modules/auth/auth.repository.js";
import { getCurrentTermsVersion } from "../../../apps/backend/src/config/terms.js";
import { ADULT_TEST_DATE_OF_BIRTH } from "./age.js";
import { getTestAdministratorPassword, getTestValidPassword } from "./test-passwords.js";

export interface SignedInAdministrator {
  userId: string;
  token: string;
  /** `Authorization` header value for supertest's `.set()`. */
  bearer: string;
  /** For actions that ask for a fresh code. */
  totpSecret: string;
}

/**
 * Creates an administrator and signs in the way a real one has to (#557): a
 * password-only session may only enrol MFA, and the first password must be
 * replaced by one that meets the administrator policy.
 */
export async function signInNewAdministrator(
  app: Express,
  prefix: string,
  role: "admin" | "superadmin" = "admin",
): Promise<SignedInAdministrator> {
  const firstPassword = getTestValidPassword();
  const userId = uuidv4();
  const email = `${prefix}-${userId}@example.com`;
  await createUser({
    id: userId,
    username: `${prefix}-${userId.slice(0, 8)}`,
    display_name: "Administrator Test",
    password_hash: await bcrypt.hash(firstPassword, 10),
    primaryEmail: email,
    emailVerified: true,
    role_code: role,
    status: "active",
    terms_accepted: true,
    terms_accepted_at: new Date().toISOString(),
    terms_version: getCurrentTermsVersion(),
    date_of_birth: ADULT_TEST_DATE_OF_BIRTH,
  });
  const login = (password: string) =>
    request(app).post("/api/v1/auth/login").send({ email, password });

  const passwordOnly = await login(firstPassword);
  const passwordOnlyBearer = `Bearer ${passwordOnly.body.tokens?.accessToken}`;
  const blocked = await request(app)
    .get("/api/v1/admin/reports")
    .set("Authorization", passwordOnlyBearer);
  expect(blocked.status).toBe(403);

  const setup = await request(app)
    .get("/api/v1/auth/2fa/setup")
    .set("Authorization", passwordOnlyBearer);
  expect(setup.status).toBe(200);
  const totpSecret = setup.body.secret as string;
  const enabled = await request(app)
    .post("/api/v1/auth/2fa/verify")
    .set("Authorization", passwordOnlyBearer)
    .send({ code: authenticator.generate(totpSecret) });
  expect(enabled.status).toBe(200);

  const loginWithMfa = async (password: string) => {
    const pending = await login(password);
    expect(pending.body).toMatchObject({
      requires2FA: true,
      pendingSessionId: expect.any(String),
    });
    const verified = await request(app)
      .post("/api/v1/auth/login/verify-2fa")
      .send({
        pendingSessionId: pending.body.pendingSessionId,
        code: authenticator.generate(totpSecret),
      });
    expect(verified.status).toBe(200);
    return verified.body.tokens.accessToken as string;
  };

  const adminPassword = getTestAdministratorPassword();
  const changed = await request(app)
    .post("/api/v1/users/change-password")
    .set("Authorization", `Bearer ${await loginWithMfa(firstPassword)}`)
    .send({ currentPassword: firstPassword, newPassword: adminPassword });
  expect(changed.status).toBe(204);

  const token = await loginWithMfa(adminPassword);
  return { userId, token, bearer: `Bearer ${token}`, totpSecret };
}
