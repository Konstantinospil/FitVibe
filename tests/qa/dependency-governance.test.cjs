#!/usr/bin/env node
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const root = path.resolve(__dirname, "../..");
// The scripts under test append to GITHUB_STEP_SUMMARY when it is set. Test runs must not
// write to the CI job summary, or fixture results (apps/example, obsolete-package) and
// duplicate real-repo rows appear next to the advisory steps' genuine output.
function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.GITHUB_STEP_SUMMARY;
  return env;
}
function report(name) {
  return JSON.parse(
    execFileSync(process.execPath, [path.join(root, "tests/qa", name)], {
      cwd: root,
      encoding: "utf8",
      env: childEnv(),
    }),
  );
}
test("relevance report recognizes resolved transitive packages", () => {
  const r = report("report-dependency-relevance.cjs");
  assert.ok(r.checkedOverrides > 0);
  for (const name of ["follow-redirects", "lodash", "ws"])
    assert.ok(!r.findings.some((f) => f.name === name), name + " incorrectly classified as absent");
});
test("source report respects declared TypeScript path aliases", () => {
  const r = report("analyze-source-dependencies.cjs");
  for (const workspace of r.workspaces)
    for (const item of workspace.undeclared)
      assert.ok(
        !["@fitvibe/types", "@fitvibe/contracts"].includes(item.name),
        workspace.workspace + " alias incorrectly flagged: " + item.name,
      );
});

test("transitive package fixture occurs after the first snapshots section", () => {
  const lock = fs.readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8");
  const firstSnapshots = lock.indexOf("\n".concat("snapshots:"));
  const transitive = lock.indexOf("  follow-redirects@1.16.2(", firstSnapshots);
  assert.ok(
    firstSnapshots >= 0 && transitive > firstSnapshots,
    "fixture must exercise post-snapshots entries",
  );
  const r = report("report-dependency-relevance.cjs");
  assert.ok(!r.findings.some((f) => f.name === "follow-redirects"));
});

function fixture(callback) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fitvibe-deps-"));
  try {
    fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
    fs.mkdirSync(path.join(dir, "apps", "example", "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "packages"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "fixture", private: true }),
    );
    fs.writeFileSync(
      path.join(dir, "apps", "example", "package.json"),
      JSON.stringify({
        name: "@fixture/example",
        dependencies: { "used-package": "^1.0.0", "unused-package": "^1.0.0" },
      }),
    );
    fs.writeFileSync(
      path.join(dir, "apps", "example", "src", "index.ts"),
      'import "used-package";\nimport "missing-package";\n',
    );
    fs.writeFileSync(
      path.join(dir, "apps", "example", "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { paths: { "@internal/types": ["../../packages/types.d.ts"] } },
      }),
    );
    fs.writeFileSync(
      path.join(dir, "pnpm-workspace.yaml"),
      "packages:\n  - 'apps/*'\noverrides:\n  'obsolete-package': '1.0.0'\n",
    );
    fs.writeFileSync(
      path.join(dir, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\npackages:\n  used-package@1.0.0:\n    resolution: {}\nsnapshots:\n  used-package@1.0.0: {}\n",
    );
    fs.writeFileSync(
      path.join(dir, "docs", "dependency-overrides.json"),
      JSON.stringify({
        overrides: [
          {
            name: "obsolete-package",
            constraint: "1.0.0",
            status: "unverified-necessity",
            reason: "Fixture",
            removalCriteria: "Fixture",
          },
        ],
      }),
    );
    return callback(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
function fixtureReport(name, dir, extra = []) {
  const stdout = execFileSync(process.execPath, [path.join(root, "tests/qa", name), ...extra], {
    cwd: root,
    encoding: "utf8",
    env: childEnv({ DEPENDENCY_AUDIT_ROOT: dir }),
  });
  try {
    return JSON.parse(stdout);
  } catch {
    return stdout;
  }
}
test("diagnostic test runs never write to the CI job summary", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fitvibe-step-summary-"));
  const stepSummary = path.join(dir, "step-summary.md");
  fs.writeFileSync(stepSummary, "");
  const previous = process.env.GITHUB_STEP_SUMMARY;
  process.env.GITHUB_STEP_SUMMARY = stepSummary;
  try {
    report("report-dependency-relevance.cjs");
    report("analyze-source-dependencies.cjs");
    fixture((fixtureDir) => {
      fixtureReport("report-dependency-relevance.cjs", fixtureDir);
      fixtureReport("analyze-source-dependencies.cjs", fixtureDir);
    });
    assert.equal(fs.readFileSync(stepSummary, "utf8"), "");
  } finally {
    if (previous === undefined) delete process.env.GITHUB_STEP_SUMMARY;
    else process.env.GITHUB_STEP_SUMMARY = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("controlled fixture reports missing imports and unused declarations", () =>
  fixture((dir) => {
    const report = fixtureReport("analyze-source-dependencies.cjs", dir);
    const app = report.workspaces.find((x) => x.workspace === path.join("apps", "example"));
    assert.ok(app.undeclared.some((x) => x.name === "missing-package"));
    assert.ok(app.unusedCandidates.some((x) => x.name === "unused-package"));
    assert.ok(!app.undeclared.some((x) => x.name === "used-package"));
  }));
test("controlled fixture flags an override with no resolved package", () =>
  fixture((dir) => {
    const report = fixtureReport("report-dependency-relevance.cjs", dir);
    assert.ok(report.findings.some((x) => x.name === "obsolete-package"));
  }));
test("controlled fixture rejects undocumented version contradictions", () =>
  fixture((dir) => {
    fs.writeFileSync(
      path.join(dir, "pnpm-workspace.yaml"),
      "packages:\n  - 'apps/*'\noverrides:\n  'used-package': '2.0.0'\n",
    );
    fs.writeFileSync(
      path.join(dir, "docs", "dependency-overrides.json"),
      JSON.stringify({
        overrides: [
          {
            name: "used-package",
            constraint: "2.0.0",
            status: "unverified-necessity",
            reason: "Fixture",
            removalCriteria: "Fixture",
          },
        ],
      }),
    );
    assert.throws(() => fixtureReport("check-dependency-overrides.cjs", dir), /Command failed/);
  }));

test("controlled fixture rejects extra root package.json overrides", () =>
  fixture((dir) => {
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "fixture", private: true, overrides: { "hidden-package": "1.0.0" } }),
    );
    assert.throws(() => fixtureReport("check-dependency-overrides.cjs", dir), /Command failed/);
  }));
test("controlled fixture rejects root pnpm.overrides", () =>
  fixture((dir) => {
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "fixture",
        private: true,
        pnpm: { overrides: { "hidden-package": "1.0.0" } },
      }),
    );
    assert.throws(() => fixtureReport("check-dependency-overrides.cjs", dir), /Command failed/);
  }));
test("resolved dependency contract rejects a direct version below the manifest requirement", () =>
  fixture((dir) => {
    fs.writeFileSync(
      path.join(dir, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\nimporters:\n  apps/example:\n    dependencies:\n      used-package:\n        specifier: ^1.2.0\n        version: 1.0.0\n",
    );
    fs.writeFileSync(
      path.join(dir, "apps/example/package.json"),
      JSON.stringify({ dependencies: { "used-package": "^1.2.0" } }),
    );
    assert.throws(() => fixtureReport("check-resolved-dependencies.cjs", dir), /Command failed/);
  }));
test("resolved dependency contract accepts a compatible direct dependency", () =>
  fixture((dir) => {
    fs.writeFileSync(
      path.join(dir, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\nimporters:\n  apps/example:\n    dependencies:\n      used-package:\n        specifier: ^1.0.0\n        version: 1.2.0\n",
    );
    const out = fixtureReport("check-resolved-dependencies.cjs", dir);
    assert.match(out, /satisfy supported manifest ranges/);
  }));

test("Lighthouse versions come only from the root pin and @lhci's own pin, without Lighthouse, Zod or Jest overrides", () => {
  // ADR-057: the root lighthouse devDependency (used by the tests/perf runners that
  // import "lighthouse") follows Dependabot; @lhci/utils keeps the exact version it pins.
  const workspace = fs.readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const inventory = JSON.parse(
    fs.readFileSync(path.join(root, "docs/dependency-overrides.json"), "utf8"),
  );
  const lock = fs.readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8");
  const rootPin = manifest.devDependencies.lighthouse;
  assert.match(rootPin, /^\d+\.\d+\.\d+$/, "root lighthouse must be an exact version");
  assert.match(
    lock,
    new RegExp(
      `\\n      lighthouse:\\n        specifier: ${rootPin.replace(/\./g, "\\.")}\\n        version: ${rootPin.replace(/\./g, "\\.")}\\(`,
    ),
    "the root importer must resolve exactly the pinned lighthouse version",
  );
  // @lhci/cli follows Dependabot as well, so derive its version from the manifest range and the
  // root importer instead of pinning a release line here (ADR-057 §4: no hard-coded version).
  const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lhciRange = manifest.devDependencies["@lhci/cli"];
  assert.ok(lhciRange, "@lhci/cli must be a root devDependency");
  const lhciCli = new RegExp(
    `\\n      '@lhci/cli':\\n        specifier: ${escapeRegExp(lhciRange)}\\n        version: (\\d+\\.\\d+\\.\\d+)\\(`,
  ).exec(lock);
  assert.ok(lhciCli, "the root importer must resolve @lhci/cli from its manifest range");
  assert.match(lock, new RegExp(`^  '@lhci/cli@${escapeRegExp(lhciCli[1])}':$`, "m"));
  const lhciUtils =
    /^  '@lhci\/utils@[^\n]+\n    dependencies:\n(?:      [^\n]+\n)*?      lighthouse: (\d+\.\d+\.\d+)\(/m.exec(
      lock,
    );
  assert.ok(lhciUtils, "@lhci/utils must declare its own lighthouse dependency");
  const allowed = new Set([rootPin, lhciUtils[1]]);
  const resolved = [...lock.matchAll(/^  '?lighthouse@(\d+\.\d+\.\d+)/gm)].map((m) => m[1]);
  assert.ok(resolved.length > 0, "lighthouse must be in the lockfile");
  for (const version of resolved)
    assert.ok(allowed.has(version), `unexpected lighthouse ${version} in the lockfile`);
  assert.doesNotMatch(workspace, /^  ['"]?(?:lighthouse|zod|chromium-bidi>zod|jest)['"]?:/m);
  assert.ok(
    !inventory.overrides.some((item) =>
      ["lighthouse", "jest", "chromium-bidi>zod", "zod"].includes(item.name),
    ),
  );
});
test("pnpm is pinned only through packageManager, matching the lockfile", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const lock = fs.readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8");
  const pinned = /^pnpm@(\d+\.\d+\.\d+)$/.exec(manifest.packageManager || "");
  assert.ok(pinned, "packageManager must pin an exact pnpm version");
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    assert.equal(manifest[field]?.pnpm, undefined, `pnpm must not be declared in root ${field}`);
  }
  assert.match(
    lock,
    new RegExp(
      `packageManagerDependencies:\\n\\s+pnpm:\\n\\s+specifier: ${pinned[1].replace(/\./g, "\\.")}\\n`,
    ),
  );
});
test("canary toolchain restore keeps packageManager and drops a re-added pnpm devDependency", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "toolchain-"));
  try {
    fs.writeFileSync(
      path.join(dir, "snapshot.json"),
      JSON.stringify({ packageManager: "pnpm@12.5.1" }),
    );
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({
        packageManager: "pnpm@99.0.0",
        devDependencies: { pnpm: "99.0.0", husky: "^9.0.0" },
      }),
    );
    execFileSync(
      process.execPath,
      [path.join(root, "scripts/dependencies/restore-toolchain.mjs"), "snapshot.json"],
      { cwd: dir, encoding: "utf8" },
    );
    const restored = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    assert.equal(restored.packageManager, "pnpm@12.5.1");
    assert.deepEqual(restored.devDependencies, { husky: "^9.0.0" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("Dockerfiles take pnpm from packageManager and deploy in legacy mode", () => {
  const dockerRoot = path.join(root, "infra/docker");
  const dockerfiles = fs
    .readdirSync(dockerRoot, { recursive: true })
    .filter((rel) => path.basename(rel).startsWith("Dockerfile"))
    .map((rel) => path.join(dockerRoot, rel))
    .filter((file) => /\bpnpm\b/.test(fs.readFileSync(file, "utf8")));
  assert.ok(dockerfiles.length >= 5, "expected the pnpm-based dev and prod Dockerfiles");
  for (const file of dockerfiles) {
    const name = path.relative(root, file);
    const text = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      text,
      /corepack prepare pnpm@|COREPACK_ENABLE_PROJECT_SPEC=0|pm_on_fail/,
      `${name} must not pin or bypass pnpm`,
    );
    assert.match(
      text,
      /corepack enable && corepack install/,
      `${name} must install pnpm from packageManager`,
    );
    assert.match(
      text,
      /test "pnpm@\$\(pnpm --version\)" = "\$\(node -p "require\('\.\/package\.json'\)\.packageManager"\)"/,
      `${name} must assert the pnpm version`,
    );
    for (const line of text.split("\n").filter((l) => /^COPY .*pnpm-lock\.yaml/.test(l))) {
      assert.match(
        line,
        /\.pnpmfile\.cjs/,
        `${name}: lockfile COPY must include .pnpmfile.cjs (pnpmfileChecksum)`,
      );
      assert.doesNotMatch(
        line,
        /packages\/\*/,
        `${name}: avoid wildcard workspace COPY destinations`,
      );
    }
    for (const line of text.split("\n").filter((l) => /^RUN\b.*\bpnpm deploy\b/.test(l))) {
      assert.match(line, /--legacy/, `${name}: pnpm deploy must use --legacy`);
    }
  }
  assert.match(
    fs.readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8"),
    /^forceLegacyDeploy: true$/m,
  );
  assert.ok(
    !fs.existsSync(path.join(root, ".npmrc")),
    "pnpm 12 ignores .npmrc settings; configure pnpm-workspace.yaml",
  );
});

test("Playwright container images match the resolved @playwright/test version", () => {
  // Browser builds ship inside the image, so a Dependabot bump of @playwright/test without the
  // matching image fails every containerised job with "Executable doesn't exist".
  const lock = fs.readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8");
  const playwrightVersions = new Set(
    [
      ...lock.matchAll(
        /\n      '@playwright\/test':\n        specifier: [^\n]+\n        version: (\d+\.\d+\.\d+)/g,
      ),
    ].map((match) => match[1]),
  );
  assert.equal(
    playwrightVersions.size,
    1,
    "every importer must resolve the same @playwright/test version",
  );
  const [playwrightVersion] = playwrightVersions;
  const workflowDir = path.join(root, ".github/workflows");
  const sources = [
    ...fs
      .readdirSync(workflowDir)
      .filter((name) => /\.ya?ml$/.test(name))
      .map((name) => path.join(workflowDir, name)),
    path.join(root, "tests/frontend/visual/scripts/update-linux-baselines.mjs"),
  ];
  const pins = sources.flatMap((file) =>
    [
      ...fs
        .readFileSync(file, "utf8")
        .matchAll(/mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)/g),
    ].map((match) => ({ file: path.relative(root, file), version: match[1] })),
  );
  assert.ok(pins.length > 0, "expected at least one pinned Playwright image");
  for (const pin of pins)
    assert.equal(
      pin.version,
      playwrightVersion,
      `${pin.file} pins Playwright image v${pin.version}`,
    );
});
