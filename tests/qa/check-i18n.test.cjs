"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const script = path.resolve(__dirname, "check-i18n.cjs");
const LOCALES_DIR = path.join("apps", "frontend", "src", "i18n", "locales");
const locales = path.resolve(__dirname, "../..", LOCALES_DIR);
const PLACEHOLDER = /\{\{\s*[\w.]+\s*\}\}/;

/** Runs the check on a copy of the app's texts after `change` has edited the German ones. */
function check(t, change = () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fitvibe-i18n-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(locales, path.join(root, LOCALES_DIR), { recursive: true });
  const file = path.join(root, LOCALES_DIR, "de", "common.json");
  const texts = JSON.parse(fs.readFileSync(file, "utf8"));
  change(texts);
  fs.writeFileSync(file, JSON.stringify(texts));
  return spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
}

/** Rewrites the first text that has a placeholder. */
function rewriteFirst(node, rewrite) {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === "string" && PLACEHOLDER.test(value)) {
      node[key] = rewrite(value);
      return true;
    }
    if (value && typeof value === "object" && rewriteFirst(value, rewrite)) return true;
  }
  return false;
}

test("accepts the app's own texts", (t) => {
  const result = check(t);
  assert.equal(result.status, 0, result.stderr);
});

test("refuses a translation with a renamed placeholder", (t) => {
  const result = check(t, (texts) => {
    assert.ok(rewriteFirst(texts, (text) => text.replace(PLACEHOLDER, "{{renamed}}")));
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Interpolation mismatch for German common\..+got .*renamed/);
});

test("refuses a translation that lost its placeholder", (t) => {
  const result = check(t, (texts) => {
    assert.ok(rewriteFirst(texts, (text) => text.replace(PLACEHOLDER, "x")));
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Interpolation mismatch for German common\./);
});

test("accepts other spacing inside a placeholder", (t) => {
  const result = check(t, (texts) => {
    assert.ok(rewriteFirst(texts, (text) => text.replace(/\{\{\s*([\w.]+)\s*\}\}/, "{{  $1  }}")));
  });
  assert.equal(result.status, 0, result.stderr);
});
