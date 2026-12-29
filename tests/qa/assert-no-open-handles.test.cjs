const assert = require("node:assert/strict");
const { test } = require("node:test");
const { check } = require("./assert-no-open-handles.cjs");

const log = (...handles) =>
  [
    "Test Suites: 1 passed, 1 total",
    "Tests:       2 passed, 2 total",
    ...(handles.length > 0
      ? [
          `Jest has detected the following ${handles.length} open handle${handles.length > 1 ? "s" : ""} potentially keeping Jest from exiting:`,
          ...handles.map(
            ({ name, at }) => `\n  ●  ${name}\n\n      at Object.<anonymous> (${at}:1:1)\n`,
          ),
        ]
      : []),
  ].join("\n");
const LIBRARY = "node_modules/rate-limiter-flexible/lib/component/MemoryStorage/MemoryStorage.js";

test("accepts a run without open handles", () => {
  assert.deepEqual(check(log()), { reviewed: [], open: [] });
});
test("refuses a timer and a server", () => {
  const { open } = check(
    log({ name: "Timeout", at: "src/a.ts" }, { name: "TCPSERVERWRAP", at: "src/b.ts" }),
  );
  assert.deepEqual(
    open.map(({ name }) => name),
    ["Timeout", "TCPSERVERWRAP"],
  );
});
test("leaves out the reviewed entry only where it comes from the library", () => {
  const { open, reviewed } = check(
    log(
      { name: "bound-anonymous-fn", at: LIBRARY },
      { name: "bound-anonymous-fn", at: "src/a.ts" },
    ),
  );
  assert.equal(reviewed.length, 1);
  assert.equal(open.length, 1);
});
test("refuses the output of a run that didn't finish", () => {
  assert.throws(() => check("PASS a.test.ts"), /not the output of a finished Jest run/);
});
