#!/usr/bin/env tsx
/**
 * Creates an administrator for the FitVibe Backoffice.
 *
 * Usage: pnpm --filter @fitvibe/backend exec tsx scripts/create-admin-user.ts
 *
 * Environment variables (in .env or the shell):
 * - ADMIN_USERNAME: login name
 * - ADMIN_EMAIL: email address
 * - ADMIN_PASSWORD: at least 16 characters; common and published example passwords are refused
 *
 * Exits with 1 and creates nothing if a value is missing or the password is refused.
 */
import "dotenv/config";
import { db } from "../src/db/connection.js";
import { createBootstrapAdmin } from "../src/modules/auth/bootstrap-admin.service.js";

async function main(): Promise<void> {
  const { ADMIN_USERNAME: username, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (!username || !email || !password) {
    throw new Error("Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD. See .env.example.");
  }
  const result = await createBootstrapAdmin({ username, email, password });
  console.warn(
    result === "created"
      ? "Administrator created. Sign in to set up two-factor sign-in and choose a new password."
      : "An account with this username already exists. Nothing was changed.",
  );
}

main()
  .catch((error: unknown) => {
    console.error("No administrator created:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.destroy());
