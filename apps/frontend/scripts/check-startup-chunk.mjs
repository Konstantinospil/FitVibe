/**
 * Every page loads the "shared-small" chunk (vite.config.ts) and with it every chunk
 * that one imports. A small component that imports, for example, an API client then
 * costs all pages extra requests, and about 150 ms each before their largest paint.
 * This check fails the build when the chunk imports one that isn't listed here.
 *
 * Fix a finding in vite.config.ts: name the module in SHARED_MODULES_WITH_IMPORTS, or
 * group what it imports. Extend this list only for something every page needs anyway.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHARED_CHUNK = "shared-small";
const NEEDED_BY_EVERY_PAGE = new Set([
  "CustomScrollbar",
  "LanguageSwitcher",
  "aether-regeneration",
  "api",
  "chunk-RDDDY3DX",
  "config",
  "index",
  "jsx-runtime", // An empty file in development builds only; otherwise part of "api".
  "page-data",
  SHARED_CHUNK,
  "theme.store",
  "withTranslation",
]);

const directory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist/client/assets/js",
);
const chunkName = (file) => file.replace(/-[\w-]{8}\.js$/, "");
const importsOf = (file) =>
  [
    ...fs
      .readFileSync(path.join(directory, file), "utf8")
      .matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g),
  ].map(([, imported]) => imported);

const shared = fs.readdirSync(directory).find((file) => chunkName(file) === SHARED_CHUNK);
if (!shared) {
  console.error(`The build has no "${SHARED_CHUNK}" chunk any more; update this check.`);
  process.exit(1);
}
const seen = new Set([shared]);
const unexpected = [];
// Sets iterate over entries added on the way.
for (const file of seen) {
  for (const imported of importsOf(file)) {
    if (!seen.has(imported) && !NEEDED_BY_EVERY_PAGE.has(chunkName(imported))) {
      unexpected.push(`${chunkName(file)} imports ${chunkName(imported)}`);
    }
    seen.add(imported);
  }
}
if (unexpected.length > 0) {
  console.error(
    `Every page would now also load:\n  ${unexpected.join("\n  ")}\nSee ${path.basename(import.meta.url)}.`,
  );
  process.exit(1);
}
console.log(`Start-up chunk check passed: ${seen.size} chunks.`);
