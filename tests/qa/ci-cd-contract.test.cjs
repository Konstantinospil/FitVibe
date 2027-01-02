const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

function assertNoExecutableDispatchInterpolation(text) {
  const resolver = text.slice(text.indexOf("- name: Resolve CI run"), text.indexOf("\n  deploy:"));
  assert.ok(
    resolver.includes("process.env.REQUESTED_CI_RUN_ID"),
    "manual run ID must be read as process data",
  );
  assert.ok(
    resolver.includes("Number.isSafeInteger"),
    "manual run ID requires safe-number validation",
  );
  const code = resolver.split("script: |")[1] || "";
  assert.doesNotMatch(
    code,
    /inputs\.ci_run_id/,
    "manual user input cannot enter generated JavaScript",
  );
}

function assertNonDestructiveBranchAudit(text) {
  assert.match(text, /contents: read/);
  assert.doesNotMatch(text, /deleteRef\s*\(/);
  assert.doesNotMatch(text, /contents: write/);
}

function assertReleaseOrdering(text) {
  const release = text.slice(text.indexOf("\n  publish_release:"));
  assert.match(release, /needs\.build_verification\.result == 'success'/);
  assert.match(release, /needs\.build\.result == 'success'/);
  assert.match(release, /already resolves to a different digest/);
  assert.ok(
    release.indexOf("Refuse mismatched immutable version tags") <
      release.indexOf("docker buildx imagetools create -t"),
  );
}

function assertRecoveryBoundary(text) {
  assert.match(text, /trap restore_previous_stack EXIT/);
  assert.match(text, /deployment_switched=1/);
  assert.match(text, /migration_started=1/);
  assert.ok(text.indexOf("migration_started=1") < text.indexOf("for task in migrateAll"));
  assert.match(text, /docker inspect --format/);
  assert.match(text, /previous-images\.env/);
}

test("workflow-dispatch data is not executable source", () => {
  const cd = read(".github/workflows/cd.yml");
  assertNoExecutableDispatchInterpolation(cd);
  assert.throws(() =>
    assertNoExecutableDispatchInterpolation(
      cd.replace("process.env.REQUESTED_CI_RUN_ID", "inputs.ci_run_id"),
    ),
  );
});

test("branch audit is read-only and does not delete branches", () => {
  const policy = read(".github/workflows/branch-policy.yml");
  assertNonDestructiveBranchAudit(policy);
  assert.throws(() =>
    assertNonDestructiveBranchAudit(policy.replace("contents: read", "contents: write")),
  );
  assert.throws(() => assertNonDestructiveBranchAudit(policy + "\ngithub.rest.git.deleteRef({});"));
});

test("release promotion requires the verified build and preflight", () => {
  const ci = read(".github/workflows/ci.yml");
  assertReleaseOrdering(ci);
  assert.throws(() =>
    assertReleaseOrdering(ci.replace("needs.build_verification.result == 'success'", "true")),
  );
});

test("failed pre-migration deployments can restore prior images", () => {
  const cd = read(".github/workflows/cd.yml");
  assertRecoveryBoundary(cd);
  assert.throws(() =>
    assertRecoveryBoundary(cd.replace("migration_started=1", "migration_started=0")),
  );
});

test("Snyk scan reports remain downloadable on failures and skipped scans", () => {
  const ci = read(".github/workflows/ci.yml");
  const security = ci.slice(ci.indexOf("\n  security:"), ci.indexOf("\n  codeql_compatibility:"));
  assert.ok(security.includes("--json-file-output=security-reports/snyk-open-source.json"));
  assert.ok(security.includes("name: snyk-security-"));
  assert.ok(security.includes("if-no-files-found: error"));
  assert.ok(security.includes("run: node --test tests/security/snyk-report.test.cjs"));
  assert.ok(security.includes("run: node scripts/security/summarize-snyk-reports.cjs"));
});

function assertPinnedRetryingK6Installer(ci) {
  const performance = ci.slice(
    ci.indexOf("\n  performance:"),
    ci.indexOf("\n  pre_main_amd64_smoke:"),
  );
  const install = performance.slice(
    performance.indexOf("      - name: Install k6"),
    performance.indexOf("      - name: Wait for PostgreSQL"),
  );
  assert.match(install, /K6_VERSION=2\.3\.0/);
  assert.match(install, /K6_SHA256=[a-f0-9]{64}/);
  assert.match(install, /--retry 8 --retry-all-errors --retry-delay 5/);
  assert.match(install, /--connect-timeout 15 --max-time 120/);
  assert.match(install, /sha256sum --check --status/);
  assert.match(install, /k6 version/);
  assert.doesNotMatch(install, /continue-on-error:/);
  assert.match(
    performance,
    /run: k6 run --summary-export=tests\/perf\/k6-summary\.json tests\/perf\/k6-smoke\.js/,
  );
  assert.match(performance, /node tests\/perf\/assert-budgets\.cjs tests\/perf\/k6-summary\.json/);
}

test("k6 installation retries transient failures without bypassing integrity or performance gates", () => {
  const ci = read(".github/workflows/ci.yml");
  assertPinnedRetryingK6Installer(ci);
  assert.throws(() =>
    assertPinnedRetryingK6Installer(ci.replace("--retry-all-errors", "--retry-connrefused")),
  );
  assert.throws(() =>
    assertPinnedRetryingK6Installer(ci.replace("sha256sum --check --status", "true")),
  );
  assert.throws(() =>
    assertPinnedRetryingK6Installer(
      ci.replace("k6 run --summary-export", "echo k6 run --summary-export"),
    ),
  );
});

function assertProxyFitsImageUploads(config, uploadService) {
  const limit = /maxBytes: (\d+) \* BYTES_PER_MEBIBYTE/.exec(uploadService);
  assert.ok(limit, "the backend image limit must be readable");
  const proxy = /^\s*client_max_body_size (\d+)m;/m.exec(config);
  assert.ok(proxy, "nginx's 1 MB default refuses ordinary photos");
  assert.ok(
    Number(proxy[1]) > Number(limit[1]),
    "the proxy limit must leave room for multipart overhead",
  );
}

test("the ingress lets every image through that the backend accepts", () => {
  const uploadService = read("apps/backend/src/services/imageUpload.service.ts");
  for (const name of ["infra/docker/prod/nginx.conf", "infra/docker/dev/nginx.conf"]) {
    const config = read(name);
    assertProxyFitsImageUploads(config, uploadService);
    assert.throws(() =>
      assertProxyFitsImageUploads(config.replace(/client_max_body_size.*/, ""), uploadService),
    );
  }
});

test("no web server logs addresses, IDs or tokens (ADR-077)", () => {
  const include = "include /etc/nginx/log-privacy.conf;";
  for (const name of ["infra/docker/prod/nginx.conf", "infra/nginx/nginx.conf"]) {
    const config = read(name);
    assert.ok(config.includes(include), `${name} must use the shared log format`);
    assert.doesNotMatch(config, /access_log (?!off)|log_format|error_log/, name);
  }
  const backoffice = read("infra/docker/prod/backoffice.nginx.conf");
  assert.match(backoffice, /access_log \S+ privacy_json;/);

  for (const name of ["infra/docker/prod/Dockerfile.ingress", "infra/nginx/Dockerfile"]) {
    assert.match(read(name), /COPY \S*log-privacy\.conf \/etc\/nginx\/log-privacy\.conf/);
  }
  assert.match(
    read("infra/docker/prod/Dockerfile.backoffice"),
    /COPY \S*log-privacy\.conf \/etc\/nginx\/conf\.d\//,
  );

  const format = /log_format privacy_json[^;]+;/.exec(read("infra/nginx/log-privacy.conf"))?.[0];
  assert.ok(format, "the shared log format must exist");
  assert.doesNotMatch(
    format,
    /\$(request|request_uri|uri|args|query_string|remote_addr|remote_user|http_\w+)\b/,
  );
  assert.doesNotMatch(read("infra/observability/promtail-config.yml"), /user_?id/i);
});

function assertMediaVolumeIsWritable(dockerfile, compose) {
  const root = /MEDIA_STORAGE_ROOT: (\S+)/.exec(compose)?.[1];
  assert.ok(root, "production must set a media storage root");
  assert.ok(
    compose.includes(`target: ${root}\n`),
    "the media volume must be mounted at the storage root",
  );
  const prepare = dockerfile.indexOf(`mkdir -p ${root} && chown nodeapp:nodeapp ${root}`);
  assert.ok(prepare > 0, "the image must create the storage root for the runtime user");
  assert.ok(
    prepare < dockerfile.indexOf("USER nodeapp"),
    "only root can hand over the storage root",
  );
}

test("the backend user owns the media volume", () => {
  const dockerfile = read("infra/docker/prod/Dockerfile.backend");
  const compose = read("infra/docker/prod/compose.yml");
  assertMediaVolumeIsWritable(dockerfile, compose);
  assert.throws(() =>
    assertMediaVolumeIsWritable(dockerfile.replace(/RUN mkdir -p.*/, ""), compose),
  );
});

test("no web server hands out metrics, and a deployment checks it (#786)", () => {
  for (const [file, publicServers] of [
    ["infra/docker/prod/nginx.conf", 1],
    ["infra/nginx/nginx.conf", 2],
    ["infra/nginx/sites-enabled/fitvibe.conf", 1],
  ]) {
    const blocks = read(file).match(/location[^{]*metrics[^{]*\{[^}]*\}/g) ?? [];
    assert.equal(blocks.length, publicServers, `${file}: one block per public server`);
    for (const block of blocks) {
      assert.match(block, /^\s*deny all;/m, file);
      assert.doesNotMatch(block, /proxy_pass/, file);
    }
  }
  assert.match(read(".github/workflows/cd.yml"), /401 \| 404\) ;;/);
});

test("Kubernetes secrets stay out of git (#790)", () => {
  const tracked = execFileSync("git", ["ls-files", "infra/kubernetes"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.match(tracked, /secrets-template\.yaml/);
  assert.doesNotMatch(tracked, /\/secrets(\.local)?\.yaml/);
  assert.match(read("infra/kubernetes/.gitignore"), /^secrets\.yaml$/m);
});

test("the example environment holds no usable administrator password (#788)", () => {
  assert.match(read(".env.example"), /^ADMIN_PASSWORD=$/m);
});

test("stacks that run the production image hold no database password (#785)", () => {
  for (const file of [
    "infra/docker/prod/compose.yml",
    "infra/docker/staging/docker-compose.staging.yml",
  ]) {
    const values = read(file).match(/(?:POSTGRES_|PG)PASSWORD: .*/g) ?? [];
    assert.ok(values.length >= 2, `${file}: database and backend need the password`);
    for (const value of values) {
      assert.match(value, /: \$\{POSTGRES_PASSWORD:\?/, file);
    }
  }
});

const versionParts = (version) => version.trim().split(".").map(Number);

function assertSetupVersion(setup, release) {
  const [setupParts, releaseParts] = [setup, release].map(versionParts);
  assert.equal(setupParts[0], releaseParts[0], "a new major version needs the setup wizard");
  const firstDifference = setupParts.findIndex((part, index) => part !== releaseParts[index]);
  assert.ok(
    firstDifference < 0 || setupParts[firstDifference] < releaseParts[firstDifference],
    "the setup can't belong to a later version",
  );
}

test("every major version needs a setup (ADR-090)", () => {
  assertSetupVersion(
    read("infra/setup/version"),
    JSON.parse(read("apps/backend/package.json")).version,
  );
  assertSetupVersion("0.14.0\n", "0.15.2");
  assert.throws(() => assertSetupVersion("0.14.0", "1.0.0"));
  assert.throws(() => assertSetupVersion("0.15.0", "0.14.9"));
});

test("a deployment stops before it changes anything if the setup is due (ADR-090)", () => {
  const cd = read(".github/workflows/cd.yml");
  const gate = cd.indexOf('if [ "${setup_done}" != "${setup_needed}" ]');
  assert.ok(gate > 0);
  for (const change of ["git checkout -B main", "compose pull", "compose stop backend"]) {
    assert.ok(gate < cd.lastIndexOf(change), change);
  }
  assert.ok(
    cd.indexOf('"dist/db/utils/${task}.js"') < cd.lastIndexOf("compose up -d --remove-orphans"),
    "the backend doesn't start without its tables",
  );
});

test("the production template holds only settings that something reads, and no secret (ADR-090)", () => {
  const template = read("infra/setup/production.env.example");
  const readers = [
    "apps/backend/src/config/env.ts",
    "apps/backend/src/db/seeds/005_users.ts",
    "infra/docker/prod/compose.yml",
  ].map(read);
  const names = [...template.matchAll(/^(?:# )?([A-Z][A-Z0-9_]*)=/gm)].map(([, name]) => name);
  assert.ok(names.length > 0);
  for (const name of names) {
    assert.ok(
      readers.some((text) => new RegExp(`\\b${name}\\b`).test(text)),
      `nothing reads ${name}`,
    );
  }
  assert.doesNotMatch(template, /^[A-Z][A-Z0-9_]*=.+$/m);
});
