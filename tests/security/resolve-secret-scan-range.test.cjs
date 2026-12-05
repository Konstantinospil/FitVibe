const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { resolveScanRange, createGit, isSha } = require("../../scripts/security/resolve-secret-scan-range.cjs");

const NULL_SHA = "0".repeat(40);
const SCRIPT = path.join(__dirname, "..", "..", "scripts", "security", "resolve-secret-scan-range.cjs");

function makeRepo(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "scan-range-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "fixture",
        GIT_AUTHOR_EMAIL: "fixture@example.invalid",
        GIT_COMMITTER_NAME: "fixture",
        GIT_COMMITTER_EMAIL: "fixture@example.invalid",
      },
    }).trim();
  git("init", "--quiet", "--initial-branch=feature");
  let counter = 0;
  const commit = () => {
    counter += 1;
    writeFileSync(path.join(dir, "file.txt"), `change ${counter}\n`);
    git("add", "file.txt");
    git("commit", "--quiet", "-m", `commit ${counter}`);
    return git("rev-parse", "HEAD");
  };
  return { dir, git, commit, api: createGit(dir) };
}

test("isSha accepts full lowercase SHAs only", () => {
  assert.ok(isSha("a".repeat(40)));
  assert.equal(isSha(NULL_SHA), false);
  assert.equal(isSha("abc123"), false);
  assert.equal(isSha("A".repeat(40)), false);
  assert.equal(isSha("$(touch pwned)".padEnd(40, "a")), false);
  assert.equal(isSha(undefined), false);
});

test("ordinary push scans from the previous branch head", (t) => {
  const repo = makeRepo(t);
  const before = repo.commit();
  const first = repo.commit();
  const after = repo.commit();
  const range = resolveScanRange(
    { eventName: "push", sha: after, before, after, firstPushedCommit: first },
    repo.api,
  );
  assert.deepEqual([range.base, range.head], [before, after]);
});

test("force push with an unreachable previous head falls back to the oldest pushed commit's parent", (t) => {
  const repo = makeRepo(t);
  const root = repo.commit();
  repo.git("checkout", "--quiet", "-b", "fix/branch");
  repo.commit();
  const oldHead = repo.commit();
  // Rewrite the branch so the old head is no longer an ancestor, then drop
  // it from the object store the way a fresh CI checkout would not have it.
  repo.git("reset", "--quiet", "--hard", root);
  const first = repo.commit();
  const after = repo.commit();
  repo.git("reflog", "expire", "--expire=now", "--all");
  repo.git("gc", "--quiet", "--prune=now");
  assert.equal(repo.api.commitExists(oldHead), false, "fixture must reproduce the missing object");

  const range = resolveScanRange(
    { eventName: "push", sha: after, before: oldHead, after, firstPushedCommit: first },
    repo.api,
  );
  assert.deepEqual([range.base, range.head], [root, after]);
});

test("force push whose previous head still exists but diverged is not used as base", (t) => {
  const repo = makeRepo(t);
  const root = repo.commit();
  repo.git("checkout", "--quiet", "-b", "fix/branch");
  const oldHead = repo.commit();
  repo.git("reset", "--quiet", "--hard", root);
  const first = repo.commit();
  const range = resolveScanRange(
    { eventName: "push", sha: first, before: oldHead, after: first, firstPushedCommit: first },
    repo.api,
  );
  assert.deepEqual([range.base, range.head], [root, first]);
});

test("new branch push (null before) scans from the oldest pushed commit's parent", (t) => {
  const repo = makeRepo(t);
  const root = repo.commit();
  const first = repo.commit();
  const after = repo.commit();
  const range = resolveScanRange(
    { eventName: "push", sha: after, before: NULL_SHA, after, firstPushedCommit: first },
    repo.api,
  );
  assert.deepEqual([range.base, range.head], [root, after]);
});

test("push of a root commit with no usable base scans full history", (t) => {
  const repo = makeRepo(t);
  const only = repo.commit();
  const range = resolveScanRange(
    { eventName: "push", sha: only, before: NULL_SHA, after: only, firstPushedCommit: only },
    repo.api,
  );
  assert.deepEqual([range.base, range.head], ["", only]);
});

test("pull request uses its base and head SHAs", (t) => {
  const repo = makeRepo(t);
  const base = repo.commit();
  const head = repo.commit();
  const range = resolveScanRange({ eventName: "pull_request", sha: "f".repeat(40), prBase: base, prHead: head }, repo.api);
  assert.deepEqual([range.base, range.head], [base, head]);
});

test("pull request with an unavailable base scans full history instead of failing", (t) => {
  const repo = makeRepo(t);
  const head = repo.commit();
  const range = resolveScanRange({ eventName: "pull_request", sha: head, prBase: "b".repeat(40), prHead: head }, repo.api);
  assert.deepEqual([range.base, range.head], ["", head]);
});

test("manual dispatch scans full history from the checked-out commit", (t) => {
  const repo = makeRepo(t);
  const head = repo.commit();
  const range = resolveScanRange({ eventName: "workflow_dispatch", sha: head }, repo.api);
  assert.deepEqual([range.base, range.head], ["", head]);
});

test("rejects a run with no valid head commit", (t) => {
  const repo = makeRepo(t);
  assert.throws(() => resolveScanRange({ eventName: "push", sha: "not-a-sha" }, repo.api), /No valid head/);
});

test("CLI writes base and head to GITHUB_OUTPUT", (t) => {
  const repo = makeRepo(t);
  const before = repo.commit();
  const after = repo.commit();
  const output = path.join(repo.dir, "github-output.txt");
  writeFileSync(output, "");
  execFileSync(process.execPath, [SCRIPT], {
    cwd: repo.dir,
    stdio: "ignore",
    env: {
      ...process.env,
      GITHUB_OUTPUT: output,
      EVENT_NAME: "push",
      CURRENT_SHA: after,
      PUSH_BEFORE: before,
      PUSH_AFTER: after,
      FIRST_PUSHED_COMMIT: after,
    },
  });
  assert.equal(readFileSync(output, "utf8"), `base=${before}\nhead=${after}\n`);
});

test("CI wires the resolved range into the TruffleHog step", () => {
  const ci = readFileSync(path.join(__dirname, "..", "..", ".github", "workflows", "ci.yml"), "utf8");
  const security = ci.slice(ci.indexOf("\n  security:"), ci.indexOf("\n  codeql_compatibility:"));
  assert.ok(security.indexOf("run: node scripts/security/resolve-secret-scan-range.cjs") < security.indexOf("name: TruffleHog OSS scan"));
  assert.match(security, /base: \$\{\{ steps\.trufflehog_range\.outputs\.base \}\}/);
  assert.match(security, /head: \$\{\{ steps\.trufflehog_range\.outputs\.head \}\}/);
  assert.doesNotMatch(security, /run:[^\n]*github\.event\./, "event data must reach scripts through env only");
});
