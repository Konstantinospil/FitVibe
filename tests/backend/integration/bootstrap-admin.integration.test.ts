import { randomUUID } from "node:crypto";
import { db } from "../../../apps/backend/src/db/connection.js";
import { createBootstrapAdmin } from "../../../apps/backend/src/modules/auth/bootstrap-admin.service.js";
import {
  activeSuperadminExists,
  bootstrapSuperadmin,
} from "../../../apps/backend/src/modules/auth/bootstrap-superadmin.service.js";
import { verifyPasswordHash } from "../../../apps/backend/src/modules/auth/password-hashing.service.js";
import { describeWithTestDatabase } from "../../setup/db-availability.js";
import { ensureRolesSeeded } from "../../setup/test-helpers.js";

// Longer than the 72 bytes at which bcrypt would cut it off
const PASSWORD = `violet harbour lantern ${"gravel ".repeat(9)}orchard`;

describeWithTestDatabase("bootstrap administrator (#788, #792)", () => {
  const username = `ops${randomUUID().slice(0, 8)}`;
  const email = `${randomUUID()}@example.test`;
  const accounts = () =>
    db("users as u").join("profiles as p", "p.user_id", "u.id").where("p.alias", username).select<
      {
        id: string;
        role_code: string;
        status: string;
        password_hash: string;
        admin_password_policy_verified_at: Date | null;
      }[]
    >("u.id", "u.role_code", "u.status", "u.password_hash", "u.admin_password_policy_verified_at");

  beforeAll(async () => {
    await ensureRolesSeeded();
  });

  afterAll(async () => {
    await db("users")
      .whereIn(
        "id",
        (await accounts()).map(({ id }) => id),
      )
      .del();
  });

  it.each([
    ["the published example", "change_me_in_production", "PASSWORD_COMMON"],
    ["a short password", "only-15-letters", "WEAK_PASSWORD"],
    ["the username", `${username} and more words`, "PASSWORD_CONTAINS_USERNAME"],
  ])("refuses %s and creates nothing", async (_case, password, code) => {
    await expect(createBootstrapAdmin({ username, email, password })).rejects.toMatchObject({
      code,
    });
    await expect(accounts()).resolves.toEqual([]);
  });

  it("creates an administrator that the app's own check accepts, whole password included", async () => {
    await expect(createBootstrapAdmin({ username, email, password: PASSWORD })).resolves.toBe(
      "created",
    );

    const [admin] = await accounts();
    expect(admin).toMatchObject({ role_code: "admin", status: "active" });
    expect(admin.password_hash).toMatch(/^\$argon2id\$/);
    await expect(verifyPasswordHash(PASSWORD, admin.password_hash)).resolves.toBe(true);
    await expect(verifyPasswordHash(PASSWORD.slice(0, 72), admin.password_hash)).resolves.toBe(
      false,
    );
    // Not attested, so the first sign-in asks for a new password
    expect(admin.admin_password_policy_verified_at).toBeNull();
  });

  it("leaves an existing account alone", async () => {
    const before = await accounts();
    await expect(
      createBootstrapAdmin({ username, email, password: `${PASSWORD} two` }),
    ).resolves.toBe("exists");
    await expect(accounts()).resolves.toEqual(before);
  });

  describe("the first superadmin (ADR-038, ADR-090)", () => {
    const enableTwoFactor = async () => {
      const [{ id }] = await accounts();
      await db("user_2fa_settings").insert({
        user_id: id,
        totp_secret: "not-used-here",
        is_enabled: true,
        is_verified: true,
      });
      return id;
    };
    const role = async () => (await accounts())[0]?.role_code;

    beforeAll(async () => {
      // Left over from other suites, and the command works only without one
      await db("users").where({ role_code: "superadmin" }).update({ role_code: "athlete" });
    });

    it("needs an administrator with two-factor sign-in", async () => {
      await expect(activeSuperadminExists()).resolves.toBe(false);
      await expect(bootstrapSuperadmin("nobody-by-this-name", "test")).rejects.toThrow("not found");
      await expect(bootstrapSuperadmin(username, "test")).rejects.toThrow("TOTP");
      await expect(role()).resolves.toBe("admin");
    });

    it("promotes the account once, signs it out and records it", async () => {
      const id = await enableTwoFactor();
      await db("auth_sessions").insert({
        jti: randomUUID(),
        user_id: id,
        expires_at: new Date(Date.now() + 60_000),
      });

      await bootstrapSuperadmin(username.toUpperCase(), "first setup");

      await expect(role()).resolves.toBe("superadmin");
      await expect(activeSuperadminExists()).resolves.toBe(true);
      await expect(
        db("auth_sessions").where({ user_id: id }).whereNull("revoked_at"),
      ).resolves.toEqual([]);
      await expect(
        db("audit_log").where({ entity_id: id, action: "superadmin_bootstrap" }).first("metadata"),
      ).resolves.toMatchObject({ metadata: { oldRole: "admin", reason: "first setup" } });
      await expect(bootstrapSuperadmin(username, "again")).rejects.toThrow("already exists");
    });

    it("doesn't count a suspended superadmin", async () => {
      const [{ id }] = await accounts();
      await db("users").where({ id }).update({ status: "suspended" });
      await expect(activeSuperadminExists()).resolves.toBe(false);
    });
  });
});
