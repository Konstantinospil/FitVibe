"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { stopChromeAndRemoveProfile } = require("./lighthouse-chrome-runtime.cjs");

const RUNTIME = "lighthouse-chrome-runtime.cjs";
const RUNNERS = [
  "run-lighthouse-authenticated.cjs",
  "run-lighthouse-backoffice.cjs",
  "run-lighthouse-public-real.cjs",
];
const source = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");

test("Chrome cleanup waits for exit and tolerates a profile it cannot remove", async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "fitvibe-lighthouse-cleanup-test-"));
  fs.writeFileSync(path.join(profile, "Local State"), "{}");
  const signals = [];
  const chrome = Object.assign(new EventEmitter(), {
    exitCode: null,
    signalCode: null,
    kill(signal) {
      signals.push(signal);
      // Chrome is still flushing its profile when it receives SIGTERM.
      setTimeout(() => {
        fs.writeFileSync(path.join(profile, "late-write"), "x");
        this.exitCode = 0;
        this.emit("exit", 0);
      }, 50);
    },
  });

  await stopChromeAndRemoveProfile(chrome, profile);
  assert.deepEqual(signals, ["SIGTERM"]);
  assert.equal(fs.existsSync(profile), false);

  // An already-exited Chrome and a missing profile are both no-ops, not errors.
  await stopChromeAndRemoveProfile(chrome, profile);
  await stopChromeAndRemoveProfile(undefined, undefined);
});

test("a profile that cannot be removed is reported, never thrown", async (context) => {
  const failure = Object.assign(new Error("ENOTEMPTY: directory not empty"), { code: "ENOTEMPTY" });
  context.mock.method(fs, "rmSync", () => {
    throw failure;
  });
  const warn = context.mock.method(console, "warn", () => undefined);

  await stopChromeAndRemoveProfile(undefined, path.join(os.tmpdir(), "fitvibe-lighthouse-kept"));
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /could not remove Chrome profile .*ENOTEMPTY/);
});

test("every Lighthouse runner uses the shared Chrome, so none can bring its own cleanup", () => {
  const ownChrome = /--user-data-dir|--remote-debugging-port|connectOverCDP/;
  const offenders = fs
    .readdirSync(__dirname)
    .filter((name) => /\.(cjs|mjs|js)$/.test(name) && !/\.test\.cjs$/.test(name))
    .filter((name) => name !== RUNTIME && ownChrome.test(source(name)));
  assert.deepEqual(offenders, []);

  for (const runner of RUNNERS) {
    assert.match(source(runner), /launchLighthouseChrome\(\)/, runner);
    assert.match(source(runner), /await chrome\?\.close\(\);/, runner);
  }
});
