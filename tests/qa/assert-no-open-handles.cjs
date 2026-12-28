#!/usr/bin/env node
/**
 * Fails when Jest reports open handles (US-11.4-AC01, #808 B2). Jest only prints them, so
 * CI saves its output with `--detectOpenHandles` and passes the file to this script.
 */
const fs = require("node:fs");

const HANDLES_START = /^Jest has detected the following (\d+) open handles?/m;
const HANDLE_NAME = /^ {2}● {2}(\S.*)$/;

/** Reviewed: Jest lists these, but they hold no timer, socket or file and end with the process. */
const NOT_A_HANDLE = [
  {
    name: "bound-anonymous-fn",
    source: /rate-limiter-flexible\/lib\/component\/MemoryStorage\/MemoryStorage\.js/,
    reason: "AsyncResource.bind() at module load only remembers a context",
  },
];

/** The handles in a Jest log, each with its name and its stack. */
function openHandles(log) {
  const start = HANDLES_START.exec(log);
  if (!start) {
    return [];
  }
  const handles = [];
  for (const line of log.slice(start.index).split("\n").slice(1)) {
    const name = HANDLE_NAME.exec(line)?.[1];
    if (name) {
      handles.push({ name, stack: "" });
    } else if (handles.length > 0) {
      handles.at(-1).stack += `${line}\n`;
    }
  }
  if (handles.length !== Number(start[1])) {
    throw new Error(`Jest reported ${start[1]} open handles, but ${handles.length} were read`);
  }
  return handles;
}

const isReviewed = ({ name, stack }) =>
  NOT_A_HANDLE.some((known) => known.name === name && known.source.test(stack));

function check(log) {
  if (!/^Tests: .*\btotal$/m.test(log)) {
    throw new Error("This is not the output of a finished Jest run");
  }
  const handles = openHandles(log);
  return { reviewed: handles.filter(isReviewed), open: handles.filter((h) => !isReviewed(h)) };
}

module.exports = { check };

if (require.main === module) {
  const { reviewed, open } = check(fs.readFileSync(process.argv[2], "utf8"));
  for (const { name, stack } of open) {
    console.error(`::error::Open handle ${name}\n${stack}`);
  }
  console.log(`${open.length} open handles (${reviewed.length} reviewed entries left out).`);
  process.exit(open.length > 0 ? 1 : 0);
}
