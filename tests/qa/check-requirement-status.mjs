#!/usr/bin/env node
/**
 * Fails when an index of the product requirements shows another status than the
 * item's own file, or when a story is Done before its criteria are.
 *
 * Usage: node tests/qa/check-requirement-status.mjs [--fix]
 * `--fix` copies the statuses into the indexes; it never changes an item's file.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compareIndex,
  indexStatus,
  itemId,
  readStatus,
  storiesDoneTooEarly,
} from "./requirement-status-core.mjs";

const ROOT = fileURLToPath(new URL("../../docs/1.Product_Requirements/", import.meta.url));
const FOLDERS = ["a.Requirements", "b.Epics", "d.User_stories", "e.Acceptance_Criteria"];
const INDEXES = [...FOLDERS.map((folder) => `${folder}/INDEX.md`), "Requirements_Catalogue.md"];
const fix = process.argv.includes("--fix");

const statuses = new Map();
for (const folder of FOLDERS) {
  for (const fileName of readdirSync(path.join(ROOT, folder))) {
    const id = itemId(fileName);
    const status = id && readStatus(readFileSync(path.join(ROOT, folder, fileName), "utf8"));
    if (status) {
      statuses.set(id, indexStatus(id, status));
    }
  }
}

const errors = [];
for (const index of INDEXES) {
  const file = path.join(ROOT, index);
  const { problems, fixed } = compareIndex(readFileSync(file, "utf8"), statuses);
  if (fix && problems.length > 0) {
    writeFileSync(file, fixed);
    console.log(`${index}: ${problems.length} statuses corrected`);
  } else {
    errors.push(
      ...problems.map(
        ({ id, listed, actual }) => `${index}: ${id} says ${listed}, its file ${actual}`,
      ),
    );
  }
}
errors.push(
  ...storiesDoneTooEarly(statuses).map(
    ({ story, open }) => `${story} is Done, but these criteria aren't: ${open.join(", ")}`,
  ),
);

if (errors.length > 0) {
  console.error(`Requirement statuses: ${errors.length} problems\n- ${errors.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log(`Requirement statuses: ${statuses.size} items, all indexes agree`);
}
