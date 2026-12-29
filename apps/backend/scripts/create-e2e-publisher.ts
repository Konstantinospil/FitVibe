/** Creates a legal officer in the disposable E2E database. Only legal-publication.spec.cjs calls this. */
import { randomUUID } from "node:crypto";
import { db } from "../src/db/connection.js";
import { createUser } from "../src/modules/auth/auth.repository.js";
import { hashPassword } from "../src/modules/auth/password-hashing.service.js";
import { acceptCurrentLegalDocument } from "../src/modules/legal/legal.service.js";

async function main(): Promise<void> {
  const {
    E2E_PUBLISHER_EMAIL: email,
    E2E_PUBLISHER_PASSWORD: password,
    DATABASE_URL,
  } = process.env;
  const database = new URL(DATABASE_URL ?? "postgres://invalid/invalid");
  if (database.hostname !== "127.0.0.1" || database.pathname !== "/fitvibe_e2e") {
    throw new Error("Only for the disposable E2E database");
  }
  if (!email || !password) {
    throw new Error("The publisher's email address and password are missing");
  }
  const now = new Date().toISOString();
  const user = await createUser({
    id: randomUUID(),
    username: email.split("@")[0],
    display_name: "Legal Publisher",
    password_hash: await hashPassword(password),
    primaryEmail: email,
    emailVerified: true,
    role_code: "legal_officer",
    locale: "en-US",
    preferred_lang: "en",
    status: "active",
    terms_accepted: true,
    terms_accepted_at: now,
    terms_version: null,
  });
  await db("users").where({ id: user.id }).update({ admin_password_policy_verified_at: now });
  await acceptCurrentLegalDocument(user.id, "terms", "e2e");
}

main()
  .then(() => db.destroy())
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
