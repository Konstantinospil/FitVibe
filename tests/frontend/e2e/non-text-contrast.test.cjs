const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  NON_TEXT_CONTRAST_MIN_RATIO,
  parseColor,
  extractSvgPaints,
  resolveBackground,
  contrastRatio,
  evaluateIconContrast,
  assertNonTextContrast,
} = require("./non-text-contrast.cjs");

const ASSETS = path.resolve(__dirname, "../../../apps/frontend/src/assets");
const readAsset = (name) => fs.readFileSync(path.join(ASSETS, name), "utf8");
// Card surfaces from the design tokens (tokens.css dark default, themes.css light).
const DARK_SURFACE = "rgb(24, 35, 41)";
const LIGHT_SURFACE = "rgb(250, 248, 244)";

test("parses hex, rgb() and rgba() colours", () => {
  assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor("#172A33"), { r: 23, g: 42, b: 51, a: 1 });
  assert.deepEqual(parseColor("#00000080"), { r: 0, g: 0, b: 0, a: 128 / 255 });
  assert.deepEqual(parseColor("rgb(24, 35, 41)"), { r: 24, g: 35, b: 41, a: 1 });
  assert.deepEqual(parseColor("rgba(0, 0, 0, 0)"), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepEqual(parseColor("rgb(10 20 30 / 50%)"), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.throws(() => parseColor("oklch(0.5 0.1 200)"), /Unsupported colour/);
});

test("reproduces WCAG reference ratios", () => {
  assert.equal(contrastRatio(parseColor("#000"), parseColor("#fff")), 21);
  assert.equal(contrastRatio(parseColor("#777"), parseColor("#777")), 1);
});

test("collects flat paints from attributes and inline styles, ignoring none", () => {
  const svg =
    '<svg fill="none"><path stroke="#123456"/><path style="fill: #abcdef; stroke:none"/></svg>';
  assert.deepEqual(extractSvgPaints(svg).sort(), ["#123456", "#abcdef"]);
});

test("refuses paints it cannot measure instead of passing them", () => {
  assert.throws(() => extractSvgPaints('<svg><path fill="url(#g)"/></svg>'), /Non-flat/);
  assert.throws(() => extractSvgPaints('<svg><path fill="currentColor"/></svg>'), /Non-flat/);
  assert.throws(() => extractSvgPaints('<svg fill="none"><path/></svg>'), /no flat fill/);
});

test("composites translucent layers over the first opaque one", () => {
  const backdrop = resolveBackground([
    "rgba(0, 0, 0, 0)",
    "rgba(255, 255, 255, 0.5)",
    "rgb(0, 0, 0)",
  ]);
  assert.deepEqual(backdrop, { r: 127.5, g: 127.5, b: 127.5, a: 1 });
  assert.throws(() => resolveBackground(["rgba(0, 0, 0, 0)"]), /No opaque background/);
});

test("the original nod mark fails on the dark card surface: the regression this guards", () => {
  const { lowest } = evaluateIconContrast({
    svgSource: readAsset("nod.svg"),
    backgroundLayers: [DARK_SURFACE],
  });
  assert.ok(lowest.ratio < NON_TEXT_CONTRAST_MIN_RATIO, `expected < 3:1, got ${lowest.ratio}`);
});

test("each theme's nod mark meets 3:1 on its own card surface", () => {
  for (const [asset, surface] of [
    ["nod_dark.svg", DARK_SURFACE],
    ["nod.svg", LIGHT_SURFACE],
  ]) {
    const { lowest } = evaluateIconContrast({
      svgSource: readAsset(asset),
      backgroundLayers: [surface],
    });
    assert.ok(lowest.ratio >= NON_TEXT_CONTRAST_MIN_RATIO, `${asset}: ${lowest.ratio}`);
  }
});

test("the page assertion fails when nothing matches, so it never passes vacuously", async () => {
  const page = { evaluate: async () => [] };
  await assert.rejects(assertNonTextContrast(page, ".missing"), /would pass vacuously/);
});

test("the page assertion names the failing icon, paint and theme", async () => {
  const page = {
    evaluate: async () => [
      {
        src: "/assets/nod.svg",
        theme: "dark",
        svgSource: readAsset("nod.svg"),
        backgroundLayers: ["rgba(0, 0, 0, 0)", DARK_SURFACE],
        blockedBy: null,
      },
    ],
  };
  await assert.rejects(
    assertNonTextContrast(page, ".home-feed-card__nod-icon"),
    /nod\.svg \[theme=dark\]: paint #172A33 on rgb\(24, 35, 41\)/,
  );
});
