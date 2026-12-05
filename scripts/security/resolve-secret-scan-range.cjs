#!/usr/bin/env node
"use strict";

/**
 * Resolves the commit range TruffleHog scans in the CI security job.
 *
 * The TruffleHog action uses `github.event.before` as the scan base on push
 * events. After a force push (rebase, amend) that commit is no longer
 * reachable from any ref, so it is absent from the checkout and the scan
 * aborts with "unable to resolve commit: object not found". This resolver
 * only hands TruffleHog a base that exists in the checkout and is an ancestor
 * of the scanned head; otherwise it falls back to the parent of the oldest
 * pushed commit, and finally to a full-history scan from head. Every fallback
 * scans at least as much history as the push introduced, never less.
 *
 * Event data is read from the environment and validated as commit SHAs
 * before it reaches git, so it is never executed as source.
 */

const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");

const SHA_PATTERN = /^[0-9a-f]{40}$/;
const NULL_SHA = "0".repeat(40);

function isSha(value) {
  return typeof value === "string" && SHA_PATTERN.test(value) && value !== NULL_SHA;
}

function createGit(cwd) {
  const run = (args) =>
    execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" }).trim();
  return {
    commitExists(sha) {
      try {
        run(["cat-file", "-e", `${sha}^{commit}`]);
        return true;
      } catch {
        return false;
      }
    },
    isAncestor(ancestor, descendant) {
      try {
        run(["merge-base", "--is-ancestor", ancestor, descendant]);
        return true;
      } catch {
        return false;
      }
    },
    firstParent(sha) {
      try {
        const parent = run(["rev-parse", "--verify", "--quiet", `${sha}^1`]);
        return isSha(parent) ? parent : "";
      } catch {
        return "";
      }
    },
  };
}

function usableBase(git, candidate, head) {
  return isSha(candidate) && candidate !== head && git.commitExists(candidate) && git.isAncestor(candidate, head);
}

/**
 * @param {object} input
 * @param {string} input.eventName  github.event_name
 * @param {string} input.sha        github.sha (checked-out commit)
 * @param {string} [input.before]   push: github.event.before
 * @param {string} [input.after]    push: github.event.after
 * @param {string} [input.firstPushedCommit] push: github.event.commits[0].id
 * @param {string} [input.prBase]   pull_request: base SHA
 * @param {string} [input.prHead]   pull_request: head SHA
 * @param {ReturnType<typeof createGit>} git
 * @returns {{ base: string, head: string, reason: string }}
 */
function resolveScanRange(input, git) {
  if (input.eventName === "pull_request") {
    const head = isSha(input.prHead) ? input.prHead : input.sha;
    if (!isSha(head)) throw new Error("No valid head commit for the pull request scan.");
    if (usableBase(git, input.prBase, head)) {
      return { base: input.prBase, head, reason: "pull request base" };
    }
    return { base: "", head, reason: "pull request base unavailable; scanning full history" };
  }

  const head = input.eventName === "push" && isSha(input.after) ? input.after : input.sha;
  if (!isSha(head)) throw new Error("No valid head commit for the secret scan.");

  if (input.eventName !== "push") {
    return { base: "", head, reason: `${input.eventName || "unknown"} event; scanning full history` };
  }

  if (usableBase(git, input.before, head)) {
    return { base: input.before, head, reason: "previous branch head" };
  }

  if (isSha(input.firstPushedCommit) && git.commitExists(input.firstPushedCommit)) {
    const parent = git.firstParent(input.firstPushedCommit);
    if (usableBase(git, parent, head)) {
      return { base: parent, head, reason: "previous head unreachable (force push or new branch); parent of oldest pushed commit" };
    }
  }

  return { base: "", head, reason: "no reachable base; scanning full history" };
}

function main() {
  const env = process.env;
  const range = resolveScanRange(
    {
      eventName: env.EVENT_NAME,
      sha: env.CURRENT_SHA,
      before: env.PUSH_BEFORE,
      after: env.PUSH_AFTER,
      firstPushedCommit: env.FIRST_PUSHED_COMMIT,
      prBase: env.PR_BASE_SHA,
      prHead: env.PR_HEAD_SHA,
    },
    createGit(process.cwd()),
  );

  console.log(`TruffleHog range: base=${range.base || "(full history)"} head=${range.head} (${range.reason})`);
  if (env.GITHUB_OUTPUT) {
    appendFileSync(env.GITHUB_OUTPUT, `base=${range.base}\nhead=${range.head}\n`);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}

module.exports = { resolveScanRange, createGit, isSha };
