import assert from "node:assert/strict";
import { test } from "node:test";
import {
  compareIndex,
  indexStatus,
  itemId,
  readStatus,
  storiesDoneTooEarly,
} from "./requirement-status-core.mjs";

test("names an item by its file, and ignores other files", () => {
  assert.equal(itemId("US-3.10-blocking-athletes.md"), "US-3.10");
  assert.equal(itemId("US-3.10-AC01.md"), "US-3.10-AC01");
  assert.equal(itemId("E21-profile-measurements.md"), "E21");
  assert.equal(itemId("NFR-004-a11y.md"), "NFR-004");
  assert.equal(itemId("FR-009-Profile-Settings-Design.md"), "FR-009");
  assert.equal(itemId("INDEX.md"), null);
});

test("reads the status with or without a line break after it", () => {
  assert.equal(readStatus("**Title**: A  \n**Status**: Done  \n"), "Done");
  assert.equal(readStatus("**Status**: Verified\n"), "Verified");
  assert.equal(readStatus("no status"), null);
});

test("shows a proposed story as open, and a proposed criterion as proposed", () => {
  assert.equal(indexStatus("US-6.2", "Proposed"), "Open");
  assert.equal(indexStatus("US-6.2", "Done"), "Done");
  assert.equal(indexStatus("US-6.2-AC01", "Proposed"), "Proposed");
});

test("reports and corrects rows that differ, whatever the column order", () => {
  const index = [
    "| ID | Title | Status |",
    "| -- | ----- | ------ |",
    "| US-1.1 | Done deal | Open |",
    "| US-9.9 | Unknown | Open |",
    "",
    "| Epic | Status |",
    "| ---- | ------ |",
    "| [E1](./E1-a.md) | Done |",
    "| [E2](./E2-b.md) | Done |",
  ].join("\n");
  const statuses = new Map([
    ["US-1.1", "Done"],
    ["E1", "Done"],
    ["E2", "Progressing"],
  ]);

  const { problems, fixed } = compareIndex(index, statuses);

  assert.deepEqual(problems, [
    { id: "US-1.1", listed: "Open", actual: "Done" },
    { id: "E2", listed: "Done", actual: "Progressing" },
  ]);
  assert.match(fixed, /\| US-1\.1 \| Done deal \| Done \|/);
  assert.match(fixed, /\| US-9\.9 \| Unknown \| Open \|/);
  assert.deepEqual(compareIndex(fixed, statuses).problems, []);
});

test("refuses a story that is Done before its criteria", () => {
  const statuses = new Map([
    ["US-1.1", "Done"],
    ["US-1.1-AC01", "Verified"],
    ["US-1.1-AC02", "Approved"],
    ["US-1.2", "Progressing"],
    ["US-1.2-AC01", "Proposed"],
    ["US-1.3", "Done"],
    ["US-1.3-AC01", "Done"],
  ]);
  assert.deepEqual(storiesDoneTooEarly(statuses), [{ story: "US-1.1", open: ["US-1.1-AC02"] }]);
});
