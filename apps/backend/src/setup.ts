/**
 * Commands for setting up a server. The setup wizard (infra/setup/wizard.sh) runs them in the
 * production image, and the auth:* scripts run them from the sources (ADR-090).
 *
 * Usage: node dist/setup.js <command>
 *
 * - check-settings [--new-database]  lists what is wrong with the environment
 * - create-keys <directory>          writes a new key pair for signing sessions
 * - superadmin-status                tells whether an active superadmin exists
 * - create-admin                     ADMIN_USERNAME, ADMIN_EMAIL, ADMIN_PASSWORD
 * - bootstrap-superadmin             SUPERADMIN_USERNAME, SUPERADMIN_BOOTSTRAP_REASON
 *
 * Lines meant for the wizard start with a fixed word and a tab, because logs share the output.
 */
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";

const SIGNING_KEY_BITS = 3072;
const ONLY_OWNER_READS = 0o400;
const OTHER_SETTINGS = "Settings";
const NEW_DATABASE_FLAG = "--new-database";

function report(...fields: string[]): void {
  process.stdout.write(`${fields.join("\t").replaceAll("\n", " ")}\n`);
}

function requireSettings<Name extends string>(...names: Name[]): Record<Name, string> {
  const values = names.map((name) => [name, process.env[name]?.trim() ?? ""] as const);
  const missing = values.filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`Set ${missing.join(", ")}.`);
  }
  return Object.fromEntries(values) as Record<Name, string>;
}

async function withDatabase(work: () => Promise<void>): Promise<void> {
  const { db } = await import("./db/connection.js");
  try {
    await work();
  } finally {
    await db.destroy();
  }
}

async function checkSettings(options: string[]): Promise<void> {
  const { findSettingProblems } = await import("./config/production-settings.js");
  const problems = findSettingProblems(process.env, {
    newDatabase: options.includes(NEW_DATABASE_FLAG),
  });
  if (problems.length === 0) {
    // Whatever else the server refuses to start with, such as unreadable signing keys
    await import("./config/env.js").catch((error: unknown) => {
      problems.push({
        setting: OTHER_SETTINGS,
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }
  for (const { setting, message } of problems) {
    report("problem", setting, message);
  }
  report("checked", String(problems.length));
}

function createKeys([directory]: string[]): Promise<void> {
  if (!directory) {
    throw new Error("Name the directory for the keys.");
  }
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: SIGNING_KEY_BITS,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  mkdirSync(directory, { recursive: true });
  // "wx" never replaces a key that is in use
  const options = { mode: ONLY_OWNER_READS, flag: "wx" };
  writeFileSync(path.join(directory, "jwt_rs256.key"), privateKey, options);
  writeFileSync(path.join(directory, "jwt_rs256.pub"), publicKey, options);
  return Promise.resolve();
}

async function superadminStatus(): Promise<void> {
  const { activeSuperadminExists } = await import("./modules/auth/bootstrap-superadmin.service.js");
  await withDatabase(async () => {
    report("superadmin", (await activeSuperadminExists()) ? "exists" : "missing");
  });
}

async function createAdmin(): Promise<void> {
  const account = requireSettings("ADMIN_USERNAME", "ADMIN_EMAIL");
  const { ADMIN_PASSWORD: password } = process.env;
  if (!password) {
    throw new Error("Set ADMIN_PASSWORD.");
  }
  const { createBootstrapAdmin } = await import("./modules/auth/bootstrap-admin.service.js");
  await withDatabase(async () => {
    const result = await createBootstrapAdmin({
      username: account.ADMIN_USERNAME,
      email: account.ADMIN_EMAIL,
      password,
    });
    report("administrator", result);
  });
}

async function makeSuperadmin(): Promise<void> {
  const settings = requireSettings("SUPERADMIN_USERNAME", "SUPERADMIN_BOOTSTRAP_REASON");
  const { bootstrapSuperadmin } = await import("./modules/auth/bootstrap-superadmin.service.js");
  await withDatabase(async () => {
    await bootstrapSuperadmin(settings.SUPERADMIN_USERNAME, settings.SUPERADMIN_BOOTSTRAP_REASON);
    report("superadmin", "created");
  });
}

const COMMANDS: Record<string, (options: string[]) => Promise<void>> = {
  "check-settings": checkSettings,
  "create-keys": createKeys,
  "superadmin-status": superadminStatus,
  "create-admin": createAdmin,
  "bootstrap-superadmin": makeSuperadmin,
};

export async function runSetup([name = "", ...options]: string[]): Promise<void> {
  loadEnv({ quiet: true });
  const command = COMMANDS[name];
  if (!command) {
    throw new Error(`Unknown command. Use one of: ${Object.keys(COMMANDS).join(", ")}.`);
  }
  await command(options);
}

const ARGUMENTS_START = 2;

if (process.env.NODE_ENV !== "test" && !process.env.JEST_WORKER_ID) {
  runSetup(process.argv.slice(ARGUMENTS_START)).catch((error: unknown) => {
    report("error", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
