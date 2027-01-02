#!/usr/bin/env node
// Runs the setup wizard and the deployment script of cd.yml against a real production stack:
// a first installation, a setup that keeps the data, one that starts empty,
// and restoring a backup (ADR-090).
//
// DELETES the Compose project "fitvibe" and /srv/stacks/fitvibe. Only for disposable machines.
//
// SETUP_E2E_DISPOSABLE=1 SETUP_E2E_IMAGES=<file> node tests/infra/setup-wizard.e2e.mjs
//
// The file holds the seven *_IMAGE references with digests, and STACK_VERSION.
// SETUP_E2E_SKIP_PULL=1 uses images that exist only on this machine.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { authenticator } = createRequire(path.join(root, "apps/backend/package.json"))(
  "@otplib/preset-default",
);

const STACK = "/srv/stacks/fitvibe";
const WIZARD = `${STACK}/setup/wizard.sh`;
const ADDRESS = "http://localhost";
const ANSWER_TIMEOUT_MS = 5 * 60 * 1000;
const PASSWORD = "violet harbour lantern gravel";
const SHORT_PASSWORD = "short";
const OLD_PHOTO = "/app/storage/avatars/old.png";

if (process.env.SETUP_E2E_DISPOSABLE !== "1") {
  throw new Error("This deletes the FitVibe stack on this machine. Set SETUP_E2E_DISPOSABLE=1.");
}
const images = Object.fromEntries(
  readFileSync(process.env.SETUP_E2E_IMAGES, "utf8")
    .split("\n")
    .filter((line) => line.includes("="))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
);

const run = (command, ...args) => execFileSync(command, args, { encoding: "utf8" }).trim();
const sql = (query) =>
  run("docker", "exec", "fitvibe-db-1", "psql", "-U", "fitvibe", "-Atc", query);
const environment = () => readFileSync(`${STACK}/.env`, "utf8");
const setting = (name) => new RegExp(`^${name}=(.*)$`, "m").exec(environment())?.[1];

function removeStack() {
  const ids = (...args) =>
    run("docker", ...args)
      .split("\n")
      .filter(Boolean);
  const project = "label=com.docker.compose.project=fitvibe";
  const containers = ids("ps", "-aq", "--filter", project);
  if (containers.length) run("docker", "rm", "-f", ...containers);
  const volumes = ids("volume", "ls", "-q", "--filter", project);
  if (volumes.length) run("docker", "volume", "rm", ...volumes);
  if (existsSync(STACK)) {
    // Some files belong to users of the containers
    run(
      "docker",
      "run",
      "--rm",
      "-u",
      "root",
      "-v",
      `${STACK}:/stack`,
      images.BACKEND_IMAGE,
      "find",
      "/stack",
      "-mindepth",
      "1",
      "-delete",
    );
  }
  mkdirSync(STACK, { recursive: true });
}

/** A repository whose main holds this checkout's infra, as the server's source directory. */
function createSource(directory) {
  const git = (...args) =>
    run(
      "git",
      "-C",
      directory,
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.test",
      ...args,
    );
  cpSync(path.join(root, "infra"), path.join(directory, "infra"), { recursive: true });
  run("git", "init", "-q", "-b", "main", directory);
  git("add", "-A");
  git("commit", "-q", "-m", "release");
  git("remote", "add", "origin", directory);
  return git("rev-parse", "HEAD");
}

function deploymentScript() {
  const workflow = readFileSync(path.join(root, ".github/workflows/cd.yml"), "utf8");
  const block = /^ {10}script: \|\n((?: {12}.*\n|\n)+)/m.exec(
    workflow.slice(workflow.indexOf("name: Deploy to production host")),
  );
  assert.ok(block, "cd.yml must hold the deployment script");
  const script = block[1].replace(/^ {12}/gm, "");
  return process.env.SETUP_E2E_SKIP_PULL === "1" ? script.replace("compose pull\n", "") : script;
}

const source = mkdtempSync(path.join(tmpdir(), "fitvibe-source-"));
const sha = createSource(source);
const script = deploymentScript();

function deploy() {
  const result = spawnSync("sh", ["-c", script], {
    encoding: "utf8",
    env: {
      ...process.env,
      ...images,
      DEPLOY_SHA: sha,
      REPOSITORY: "example/fitvibe",
      PROD_SOURCE_DIR: source,
      PROD_STACK_DIR: STACK,
    },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

function deploySuccessfully() {
  const { status, output } = deploy();
  assert.equal(status, 0, output);
  return output;
}

/** Answers the wizard's questions in order and fails if it asks something else. */
class Wizard {
  constructor() {
    // No gh: the test starts the deployment itself
    this.process = spawn(WIZARD, { env: { ...process.env, GH_TOKEN: "", GITHUB_TOKEN: "" } });
    this.output = "";
    this.position = 0;
    for (const stream of [this.process.stdout, this.process.stderr]) {
      stream.on("data", (data) => {
        this.output += data;
        process.stdout.write(data);
      });
    }
    this.exit = new Promise((resolve) => this.process.on("close", resolve));
    this.exit.then(() => (this.closed = true));
  }

  async until(text) {
    const end = Date.now() + ANSWER_TIMEOUT_MS;
    for (;;) {
      const found = this.output.indexOf(text, this.position);
      if (found >= 0) {
        this.position = found + text.length;
        return;
      }
      if (this.closed || Date.now() > end) {
        throw new Error(`The wizard never said "${text}".`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async answer(question, reply) {
    await this.until(question);
    process.stdout.write("\n");
    this.process.stdin.write(`${reply}\n`);
  }

  async answerAll(answers) {
    for (const [question, reply] of answers) {
      await this.answer(question, reply);
    }
  }
}

/** The browser's part: accept the terms, turn on two-factor sign-in. */
async function enrol(username) {
  const cookies = new Map();
  const call = async (method, route, body) => {
    // First, because it also sets the cookie that belongs to the token
    const csrf = body && (await call("GET", "/api/v1/csrf-token")).data.csrfToken;
    const response = await fetch(ADDRESS + route, {
      method,
      headers: {
        origin: ADDRESS,
        cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
        ...(body && {
          "content-type": "application/json",
          "x-csrf-token": csrf,
        }),
      },
      body: body && JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      cookies.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1));
    }
    return { status: response.status, data: await response.json().catch(() => ({})) };
  };
  const signIn = () => call("POST", "/api/v1/auth/login", { email: username, password: PASSWORD });
  assert.equal((await signIn()).data.error?.code, "TERMS_VERSION_OUTDATED");
  assert.equal(
    (await call("POST", "/api/v1/auth/terms/accept", { terms_accepted: true })).status,
    200,
  );
  assert.equal((await signIn()).data.requires2FA, false);
  const { secret } = (await call("GET", "/api/v1/auth/2fa/setup")).data;
  const enabled = await call("POST", "/api/v1/auth/2fa/enable", {
    code: authenticator.generate(secret),
  });
  assert.equal(enabled.status, 200);
}

async function setUpSuperadmin(wizard, username) {
  await wizard.answerAll([
    ["Username for the superadmin", username],
    ["exist already", "n"],
    ["Email address", `${username}-mail@example.test`],
    ["First password", SHORT_PASSWORD],
    ["same password again", SHORT_PASSWORD],
  ]);
  await wizard.until("needs 16 to 128 characters");
  await wizard.answerAll([
    ["First password", PASSWORD],
    ["same password again", PASSWORD],
    ["Press Enter", ""],
  ]);
  await wizard.until("Two-factor sign-in isn't on yet");
  await enrol(username);
  await wizard.answer("Press Enter", "");
  await wizard.until(`${username} is superadmin now`);
  assert.equal(await wizard.exit, 0);
}

const superadmins = () =>
  sql(
    "SELECT p.alias FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.role_code = 'superadmin'",
  );

async function firstInstallation() {
  const refused = deploy();
  assert.equal(refused.status, 1);
  assert.match(refused.output, /Nothing was deployed/);
  assert.equal(
    run("docker", "ps", "-q", "--filter", "label=com.docker.compose.project=fitvibe"),
    "",
  );

  const wizard = new Wizard();
  await wizard.answerAll([
    ["Send email", "n"],
    ["Address athletes open", ADDRESS],
    ["Address of the Backoffice", ""],
    ["Apply this", "y"],
  ]);
  await wizard.until("Waiting for");
  assert.match(deploySuccessfully(), /WARNING: there is no superadmin/);
  await setUpSuperadmin(wizard, "first");
  assert.equal(superadmins(), "first");
  assert.equal(setting("COOKIE_SECURE"), "false");
  assert.equal(setting("ALLOWED_ORIGINS"), `${ADDRESS},${ADDRESS}:8081`);
  assert.match(run(WIZARD, "--check"), /Everything is fine/);
}

async function setupThatKeepsTheData() {
  const key = setting("TOTP_ENCRYPTION_KEY");
  sql(`ALTER ROLE fitvibe PASSWORD '${SHORT_PASSWORD}'`);
  writeFileSync(
    `${STACK}/.env`,
    environment().replace(
      /^POSTGRES_PASSWORD=.*$/m,
      `POSTGRES_PASSWORD=${SHORT_PASSWORD}\nMY_OWN=1`,
    ),
  );
  rmSync(`${STACK}/setup-version`);

  const changedNothing = new Wizard();
  await changedNothing.answerAll([
    ["Your choice", "2"],
    ["Type DELETE", "yes"],
  ]);
  assert.equal(await changedNothing.exit, 1);
  assert.equal(setting("POSTGRES_PASSWORD"), SHORT_PASSWORD);
  assert.equal(superadmins(), "first");

  const wizard = new Wizard();
  await wizard.answerAll([
    ["Your choice", "1"],
    ["Create a new value for POSTGRES_PASSWORD", "y"],
    ["Apply this", "y"],
  ]);
  await wizard.until("Waiting for");
  assert.doesNotMatch(deploySuccessfully(), /WARNING/);
  await wizard.until("There is a superadmin.");
  assert.equal(await wizard.exit, 0);
  assert.equal(superadmins(), "first");
  assert.equal(setting("TOTP_ENCRYPTION_KEY"), key);
  assert.equal(setting("MY_OWN"), "1");
  assert.notEqual(setting("POSTGRES_PASSWORD"), SHORT_PASSWORD);
}

async function setupThatStartsEmpty() {
  const key = setting("TOTP_ENCRYPTION_KEY");
  run(
    "docker",
    "exec",
    "fitvibe-backend-1",
    "sh",
    "-c",
    `mkdir -p $(dirname ${OLD_PHOTO}) && touch ${OLD_PHOTO}`,
  );

  const wizard = new Wizard();
  await wizard.answerAll([
    ["Go through it again", "y"],
    ["Your choice", "2"],
    ["Type DELETE", "DELETE"],
  ]);
  await wizard.until("Waiting for");
  deploySuccessfully();
  await setUpSuperadmin(wizard, "second");
  assert.equal(superadmins(), "second");
  assert.equal(sql("SELECT count(*) FROM profiles WHERE alias = 'first'"), "0");
  assert.notEqual(setting("TOTP_ENCRYPTION_KEY"), key);
  assert.equal(setting("FRONTEND_URL"), ADDRESS);
  assert.notEqual(
    spawnSync("docker", ["exec", "fitvibe-backend-1", "test", "-e", OLD_PHOTO]).status,
    0,
    "uploads must be gone",
  );
}

async function restoringABackup() {
  const backup = path.join(
    STACK,
    "setup-backups",
    readdirSync(`${STACK}/setup-backups`).sort().at(-1),
  );
  const restored = spawnSync(`${STACK}/setup/restore.sh`, [backup], {
    encoding: "utf8",
    input: "RESTORE\n",
  });
  assert.equal(restored.status, 0, restored.stdout + restored.stderr);
  deploySuccessfully();
  assert.equal(superadmins(), "first");
  run("docker", "exec", "fitvibe-backend-1", "test", "-e", OLD_PHOTO);
  assert.match(run(WIZARD, "--check"), /Everything is fine/);
}

const SCENARIOS = [
  firstInstallation,
  setupThatKeepsTheData,
  setupThatStartsEmpty,
  restoringABackup,
];

try {
  removeStack();
  for (const scenario of SCENARIOS) {
    console.log(`\n##### ${scenario.name}`);
    await scenario();
  }
  console.log("\nAll setup scenarios passed.");
} finally {
  rmSync(source, { recursive: true, force: true });
}
process.exit(0);
