import { randomUUID } from "node:crypto";
import { db } from "../../db/connection.js";

const SUPERADMIN_ROLE = "superadmin";

/** Whether somebody can administer the app, appoint administrators and legal officers. */
export async function activeSuperadminExists(): Promise<boolean> {
  const superadmin = await db("users")
    .where({ role_code: SUPERADMIN_ROLE, status: "active" })
    .whereNull("deleted_at")
    .first<{ id: string }>("id");
  return Boolean(superadmin);
}

/**
 * Makes an administrator the first superadmin (ADR-038). Refused once one exists; from then on
 * only the Backoffice changes the role. Signs the account out everywhere.
 */
export async function bootstrapSuperadmin(username: string, reason: string): Promise<void> {
  await db.transaction(async (trx) => {
    const existing = await trx("users")
      .where({ role_code: SUPERADMIN_ROLE })
      .whereNull("deleted_at")
      .first<{ id: string }>("id");
    if (existing) {
      throw new Error("Bootstrap refused: a superadmin already exists.");
    }

    const user = await trx("users as u")
      .join("profiles as p", "p.user_id", "u.id")
      .leftJoin("user_2fa_settings as t", "t.user_id", "u.id")
      .select(
        "u.id",
        "u.role_code as role",
        "u.status",
        trx.raw(
          'COALESCE(t.is_enabled, false) AND COALESCE(t.is_verified, false) as "totpVerified"',
        ),
      )
      .whereRaw("LOWER(p.alias) = ?", [username.toLowerCase()])
      .whereNull("u.deleted_at")
      .first<{ id: string; role: string; status: string; totpVerified: boolean } | undefined>();

    if (!user) {
      throw new Error("Bootstrap target not found.");
    }
    if (user.role !== "admin" || user.status !== "active") {
      throw new Error("Bootstrap target must be an active admin.");
    }
    if (!user.totpVerified) {
      throw new Error("Bootstrap target must have verified authenticator TOTP enabled.");
    }

    const now = new Date();
    await trx("users")
      .where({ id: user.id, role_code: "admin" })
      .update({ role_code: SUPERADMIN_ROLE, updated_at: now });
    for (const table of ["auth_sessions", "refresh_tokens"]) {
      await trx(table)
        .where({ user_id: user.id })
        .whereNull("revoked_at")
        .update({ revoked_at: now });
    }

    await trx("audit_log").insert({
      id: randomUUID(),
      actor_user_id: null,
      entity_type: "user_role",
      entity_id: user.id,
      action: "superadmin_bootstrap",
      outcome: "success",
      metadata: {
        source: "local_cli",
        oldRole: "admin",
        newRole: SUPERADMIN_ROLE,
        reason,
        targetAlias: username,
      },
      created_at: now,
    });
  });
}
