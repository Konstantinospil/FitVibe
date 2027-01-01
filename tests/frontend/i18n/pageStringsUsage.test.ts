import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../../../apps/frontend/src");
const ENTRY = path.join(SRC, "bootstrap.ts");

/** Who may show a section's keys: each loads its bundle (`i18n/pageStrings.ts`) first. */
const OWNERS: Record<string, string[]> = {
  settings: ["pages/Settings.tsx", "components/FirstLoginTwoFactorPrompt.tsx"],
  insightsSurface: ["pages/Insights.tsx"],
  liveWorkout: ["pages/LiveWorkout.tsx", "pages/StartWorkout.tsx"],
  badges: ["pages/Badges.tsx", "pages/Dashboard.tsx"],
  social: ["pages/Social.tsx", "pages/SharedWorkout.tsx", "pages/SessionDetail.tsx"],
  pointsHistory: ["pages/PointsHistory.tsx"],
  trackingConsent: ["pages/Journal.tsx", "pages/Settings.tsx"],
  correctWorkout: ["pages/CorrectWorkout.tsx"],
  exerciseLibrary: ["pages/Library.tsx"],
  progressPhotos: ["components/profile/loadMeasurementsPanel.ts"],
  legalConsent: ["pages/Terms.tsx", "pages/Privacy.tsx"],
};

const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)["'](\.[^"']+)["']/g;

function resolveImport(from: string, specifier: string): string | undefined {
  // Some modules name the compiled file ("./Router.js").
  const base = path.resolve(path.dirname(from), specifier.replace(/\.js$/, ""));
  return [
    `${base}.tsx`,
    `${base}.ts`,
    path.join(base, "index.tsx"),
    path.join(base, "index.ts"),
    base,
  ]
    .filter((file) => /\.tsx?$/.test(file))
    .find((file) => fs.existsSync(file));
}

/** Every module the app loads, without going through the files in `stopAt`. */
function reachable(stopAt: ReadonlySet<string>): Set<string> {
  const seen = new Set([ENTRY]);
  const queue = [ENTRY];
  for (let file = queue.pop(); file; file = queue.pop()) {
    for (const [, specifier] of fs.readFileSync(file, "utf8").matchAll(IMPORT)) {
      const next = resolveImport(file, specifier);
      if (next && !seen.has(next) && !stopAt.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

describe("page strings are used only where they are loaded", () => {
  it.each(Object.entries(OWNERS))("%s", (section, owners) => {
    const ownerFiles = owners.map((owner) => path.join(SRC, owner));
    const everything = reachable(new Set());
    // The walk works at all: it finds the owners from the entry.
    expect(ownerFiles.filter((owner) => !everything.has(owner))).toEqual([]);

    const key = new RegExp(`["'\`]${section}\\.[a-zA-Z]`);
    const strays = [...reachable(new Set(ownerFiles))]
      .filter((file) => key.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.relative(SRC, file));
    expect(strays).toEqual([]);
  });

  it("loads the strings of every page a signed-in athlete can open", () => {
    const routes = fs.readFileSync(path.join(SRC, "routes/ProtectedRoutes.tsx"), "utf8");
    const missing = Object.entries(OWNERS).flatMap(([section, owners]) =>
      owners
        .filter((owner) => owner.startsWith("pages/"))
        .map((owner) => path.basename(owner, ".tsx"))
        .filter((page) => {
          const [, strings] =
            new RegExp(`withPageStrings\\(load${page},([^)]*)\\)`).exec(routes) ?? [];
          return !strings?.includes(`"${section}"`);
        })
        .map((page) => `${page}: ${section}`),
    );
    expect(missing).toEqual([]);
  });

  // Registered under its own name (`i18n/config`), so a wrapped file shows raw keys.
  it.each(Object.keys(OWNERS))(
    "%s.json holds the section's content, not the section",
    (section) => {
      const file = path.join(SRC, "i18n/locales/en", `${section}.json`);
      expect(Object.keys(JSON.parse(fs.readFileSync(file, "utf8")) as object)).not.toContain(
        section,
      );
    },
  );
});
