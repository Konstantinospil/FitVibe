import { randomUUID } from "node:crypto";
import { db } from "../../db/connection.js";
import { createUser, findUserByUsername } from "./auth.repository.js";
import { isCommonPassword } from "./common-passwords.blocklist.js";
import { hashPassword } from "./password-hashing.service.js";
import { assertPasswordPolicy } from "./passwordPolicy.js";
import { HttpError } from "../../utils/http.js";

const BOOTSTRAP_ROLE = "admin";

export interface BootstrapAdminInput {
  username: string;
  email: string;
  password: string;
}

/**
 * Creates an administrator from the command line. The password follows the same policy and
 * hashing as in the app (#788, #792). It came from an environment file, so it isn't attested:
 * the administrator has to choose a new one, and set up the second factor, after signing in.
 */
export async function createBootstrapAdmin({
  username,
  email,
  password,
}: BootstrapAdminInput): Promise<"created" | "exists"> {
  if (isCommonPassword(password)) {
    throw new HttpError(400, "PASSWORD_COMMON", "PASSWORD_COMMON");
  }
  assertPasswordPolicy(password, { username, email, role: BOOTSTRAP_ROLE });

  if (await findUserByUsername(username)) {
    return "exists";
  }

  const passwordHash = await hashPassword(password);
  await db.transaction(async (trx) => {
    await trx("roles")
      .insert({ code: BOOTSTRAP_ROLE, description: "Platform administrator" })
      .onConflict("code")
      .ignore();
    await createUser(
      {
        id: randomUUID(),
        username,
        display_name: "Administrator",
        status: "active",
        role_code: BOOTSTRAP_ROLE,
        password_hash: passwordHash,
        primaryEmail: email,
        emailVerified: true,
      },
      trx,
    );
  });
  return "created";
}
