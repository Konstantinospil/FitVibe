import { randomUUID } from "node:crypto";
import { db } from "../../../apps/backend/src/db/connection.js";
import { createBootstrapAdmin } from "../../../apps/backend/src/modules/auth/bootstrap-admin.service.js";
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
});
