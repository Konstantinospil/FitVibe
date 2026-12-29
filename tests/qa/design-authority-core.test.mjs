import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeDesignSources } from "./design-authority-core.mjs";
import { analyzeInlineStyles, INLINE_RULES } from "./inline-style-core.mjs";

const run = (source, authority = false) =>
  analyzeDesignSources(
    { "consumer.css": source },
    { authorities: new Set(authority ? ["consumer.css"] : []) },
  ).findings.map((f) => f.type);

test("flags unauthorized token definition", () => {
  assert.ok(run(":root { --space-custom: 17px }").includes("unauthorized-definition"));
});
test("flags undeclared token even inside nested calc", () => {
  assert.ok(run(".a { padding: calc(var(--missing) * 2) }").includes("unresolved-token"));
});
test("flags literal dimensions in component CSS", () => {
  assert.ok(run(".a { max-width: 760px; gap: 13px }").includes("magic-number"));
});
test("accepts token-based component geometry", () => {
  assert.deepEqual(
    analyzeDesignSources(
      {
        "tokens.css": ":root { --space: 1rem }",
        "consumer.css": ".a { padding: var(--space); width: 100%; display: grid }",
      },
      { authorities: new Set(["tokens.css"]) },
    ).findings,
    [],
  );
});
test("detects indirect circular references", () => {
  assert.ok(
    run(":root { --a: var(--b); --b: var(--c); --c: var(--a) }", true).includes("cyclic-token"),
  );
});

// Inline styles and hover handlers in TSX (#414, #808 B6): one case per rule.
const inline = (...pages) =>
  analyzeInlineStyles(Object.fromEntries(pages.map((page, i) => [`Page${i}.tsx`, page]))).map(
    (finding) => finding.rule,
  );

for (const [name, style] of [
  ["pixels", '{ width: "13px" }'],
  ["rem", '{ marginBottom: "0.9rem" }'],
  ["a number without a unit", "{ width: 77 }"],
  ["a size inside calc()", '{ maxHeight: "calc(100vh - 260px)" }'],
  ["a size in one branch of a condition", '{ maxHeight: open ? "120px" : "0" }'],
  ["a border width in a template", "{ border: `1px solid ${color}` }"],
]) {
  test(`refuses a hard-coded size: ${name}`, () => {
    assert.deepEqual(inline(`const a = <div style={${style}} />;`), [INLINE_RULES.size]);
  });
}
test("refuses a hard-coded size in a CSSProperties constant", () => {
  assert.deepEqual(inline('const box: React.CSSProperties = { gap: "13px" };'), [
    INLINE_RULES.size,
  ]);
});
test("refuses a hard-coded shadow", () => {
  assert.deepEqual(
    inline('const a = <div style={{ boxShadow: "0 2px 8px var(--color-border)" }} />;'),
    [INLINE_RULES.shadow],
  );
});
test("refuses an inline style that is used more than once, also across files", () => {
  const page =
    'const a = <div style={{ display: "flex", color: "inherit", gap: "var(--space-md)" }} />;';
  assert.deepEqual(inline(page, page), [INLINE_RULES.reusable, INLINE_RULES.reusable]);
  assert.deepEqual(inline(page), []);
});
test("refuses hover effects in JavaScript, through state or the element's style", () => {
  assert.deepEqual(inline("const a = <a onMouseEnter={() => setHovered(true)} />;"), [
    INLINE_RULES.hover,
  ]);
  assert.deepEqual(
    inline('const a = <a onPointerEnter={(e) => { e.currentTarget.style.color = "red"; }} />;'),
    [INLINE_RULES.hover],
  );
});
test("accepts tokens, relative sizes and pointer handlers that aren't effects", () => {
  assert.deepEqual(
    inline(
      'const a = <div style={{ width: "100%", minHeight: "100vh", flex: 1, top: 0, gap: "var(--space-md)" }} />;',
      "const a = <li onMouseEnter={() => setFocusedIndex(index)} />;",
      'const limits = { width: "13px", height: 77 };',
    ),
    [],
  );
});
test("accepts an exception only with a reason", () => {
  const page = (reason) =>
    `const a = <rect\n  // architecture-inline: javascript-hover -- ${reason}\n  onPointerEnter={() => setHovered(1)}\n/>;`;
  assert.deepEqual(inline(page("Shows the value of one bar.")), []);
  assert.deepEqual(inline(page("ok")), [INLINE_RULES.hover]);
});
test("the Backoffice copies of shared component tokens match the athlete app", () => {
  const tokens = (file) => {
    const css = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    return new Map(
      [...css.matchAll(/^\s*(--(?:control|field|avatar|modal-width)-[\w-]+):\s*([^;]+);/gm)].map(
        ([, name, value]) => [name, value],
      ),
    );
  };
  const source = tokens("apps/frontend/src/styles/tokens.css");
  const copies = [...tokens("apps/backoffice/src/styles/global.css")];
  assert.ok(copies.length > 0);
  assert.deepEqual(
    copies.filter(([name, value]) => source.get(name) !== value),
    [],
  );
});
