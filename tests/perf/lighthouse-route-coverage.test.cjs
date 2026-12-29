"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const {
  auditedRoutes,
  conditionalRoutes,
  backofficeRoutes,
  auditUrl,
} = require("./lighthouse-routes.cjs");
const { verifyRouteIdentity } = require("./lighthouse-report-contract.cjs");

const root = path.resolve(__dirname, "../..");
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "lighthouserc.ci.json"), "utf8"));
const pageIdentity = {
  categories: Object.fromEntries(
    ["performance", "accessibility", "best-practices", "seo"].map((name) => [name, { score: 0.8 }]),
  ),
};

test("Every declared frontend route has an audited or explicitly conditional scenario", () => {
  const keys = [...auditedRoutes, ...conditionalRoutes].map(({ mode, path }) => mode + ":" + path);
  assert.equal(new Set(keys).size, keys.length, "No duplicate scenarios");

  for (const [file, mode] of [
    ["apps/frontend/src/routes/PublicRoutes.tsx", "public"],
    ["apps/frontend/src/routes/ProtectedRoutes.tsx", "athlete"],
  ]) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    const paths = [...source.matchAll(/<Route\b[^>]*\bpath="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((value) => value !== "*" && !(mode === "athlete" && value.startsWith("/login")));
    paths.push("/");
    for (const segment of paths) {
      const pathname = segment === "/" ? segment : "/" + segment.replace(/^\//, "");
      assert.ok(keys.includes(mode + ":" + pathname), file + " has an unowned route " + pathname);
    }
  }
  assert.ok(
    conditionalRoutes.every((scenario) => scenario.fixture),
    "State-gated pages need a fixture requirement",
  );
});

test("Every backoffice UI route is inventoried before expanding its Lighthouse environment", () => {
  const source = fs.readFileSync(path.join(root, "apps/backoffice/src/App.tsx"), "utf8");
  const declared = [...source.matchAll(/<Route\b[^>]*\bpath="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((value) => value !== "/");
  const known = new Set(backofficeRoutes.map((route) => route.path));
  for (const route of declared) {
    assert.ok(
      known.has("/" + route.replace(/^\//, "")),
      "Backoffice route is missing from inventory: " + route,
    );
  }
  assert.equal(known.size, backofficeRoutes.length, "No duplicate backoffice paths");
});

test("Canonical real-backend public Lighthouse configuration retains four runs per route", () => {
  assert.deepEqual(
    [...config.ci.collect.url].sort(),
    [...new Set(require("./lighthouse-routes.cjs").publicRoutes)]
      .map((route) => new URL(route, "http://127.0.0.1:4173").toString())
      .sort(),
    "Each ordinary public page must be audited; do not silently replace pages with login",
  );
  assert.equal(config.ci.collect.numberOfRuns, 4);
});

test("Wrong or redirected Lighthouse pages cannot pass as the requested route", () => {
  const target = { mode: "athlete", path: "/calendar" };
  assert.throws(
    () =>
      verifyRouteIdentity(target, {
        requestedUrl: auditUrl(target),
        finalDisplayedUrl: "http://127.0.0.1:4180/login",
        ...pageIdentity,
      }),
    /redirected or replaced/,
  );
  assert.throws(
    () =>
      verifyRouteIdentity(target, {
        requestedUrl: auditUrl(target),
        finalDisplayedUrl: auditUrl(target),
        categories: { performance: { score: 0.8 } },
      }),
    /Missing Lighthouse/,
  );
  assert.doesNotThrow(() =>
    verifyRouteIdentity(target, {
      requestedUrl: auditUrl(target),
      finalDisplayedUrl: auditUrl(target),
      ...pageIdentity,
    }),
  );
});

test("Browser bootstrap allows every ordinary unauthenticated public audit route", () => {
  const source = fs.readFileSync(path.join(root, "apps/frontend/src/bootstrap.ts"), "utf8");
  const list = source.match(/const PUBLIC_ROUTES = new Set<string>\(\[([\s\S]*?)\]\)/);
  assert.ok(list, "Expected the canonical bootstrap public route allow-list");
  const allowed = new Set([...list[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]));
  const { publicRoutes } = require("./lighthouse-routes.cjs");
  for (const route of publicRoutes) {
    assert.ok(allowed.has(route), "Bootstrap redirects declared public route to login: " + route);
  }
});

test("Authenticated Calendar preflight uses the real Calendar surface marker", () => {
  const selector = require("./lighthouse-page-readiness.cjs").getPageReadySelector("/calendar");
  assert.equal(selector, ".calendar-surface[aria-labelledby='calendar-title']");
  const source = fs.readFileSync(path.join(root, "apps/frontend/src/pages/Calendar.tsx"), "utf8");
  assert.match(
    source,
    /<section className="training-page calendar-surface" aria-labelledby="calendar-title">/,
  );
});

test("Real-backend public configuration preserves the canonical three-run budgets", () => {
  const { publicConfigForOrigin } = require("./run-lighthouse-public-real.cjs");
  const configured = publicConfigForOrigin("http://127.0.0.1:4180");
  assert.equal(configured.ci.collect.numberOfRuns, config.ci.collect.numberOfRuns);
  assert.deepEqual(configured.ci.assert.assertions, config.ci.assert.assertions);
  assert.deepEqual(
    configured.ci.collect.url,
    require("./lighthouse-routes.cjs").publicRoutes.map((pathname) =>
      new URL(pathname, "http://127.0.0.1:4180").toString(),
    ),
  );
  assert.throws(() => publicConfigForOrigin("https://fitvibe.app"), /loopback/);
});

test("Real-backend public reports cannot pass with failed or missing API dependencies", () => {
  const { assessPublicReport } = require("./run-lighthouse-public-real.cjs");
  const origin = "http://127.0.0.1:4180";
  const pathname = "/terms";
  const requestedUrl = new URL(pathname, origin).toString();
  const valid = {
    requestedUrl,
    finalDisplayedUrl: requestedUrl,
    categories: pageIdentity.categories,
    audits: {
      "network-requests": {
        details: {
          items: [
            {
              url: new URL("/api/v1/legal/documents/terms?language=en", origin).toString(),
              statusCode: 200,
            },
          ],
        },
      },
      "lcp-breakdown-insight": {
        details: { items: [{ type: "node", nodeLabel: "Terms and Conditions" }] },
      },
    },
  };
  assert.deepEqual(assessPublicReport(valid, pathname, origin).errors, []);
  const missing = {
    ...valid,
    audits: { ...valid.audits, "network-requests": { details: { items: [] } } },
  };
  assert.match(
    assessPublicReport(missing, pathname, origin).errors.join(" "),
    /missing successful backend/,
  );
  const failed = {
    ...valid,
    audits: {
      ...valid.audits,
      "network-requests": {
        details: {
          items: [
            {
              url: new URL("/api/v1/legal/documents/terms?language=en", origin).toString(),
              statusCode: 404,
            },
          ],
        },
      },
    },
  };
  assert.match(assessPublicReport(failed, pathname, origin).errors.join(" "), /backend 404/);
  const wrongContent = {
    ...valid,
    audits: {
      ...valid.audits,
      "lcp-breakdown-insight": {
        details: { items: [{ type: "node", nodeLabel: "Error" }] },
      },
    },
  };
  assert.match(
    assessPublicReport(wrongContent, pathname, origin).errors.join(" "),
    /error instead of content/,
  );
});

test("Every public route has a rendered-content contract in both real consent scenarios", async () => {
  const { publicRoutes } = require("./lighthouse-routes.cjs");
  const {
    publicContent,
    verifyPublicContent,
    consentBannerRoutes,
  } = require("./lighthouse-public-readiness.cjs");
  assert.deepEqual(Object.keys(publicContent).sort(), [...publicRoutes].sort());

  for (const scenario of ["first-visit", "consented"]) {
    for (const pathname of publicRoutes) {
      const selectors = [];
      const page = {
        locator(selector) {
          selectors.push(selector);
          return {
            first() {
              return this;
            },
            async waitFor() {},
            async textContent() {
              return "Rendered, translated page content";
            },
            async count() {
              return 0;
            },
          };
        },
      };
      await verifyPublicContent(page, pathname, scenario);
      assert.ok(
        selectors.includes(publicContent[pathname].landmark),
        pathname + ": heading checked",
      );
      assert.ok(selectors.includes(".cookie-consent-backdrop"), pathname + ": consent UI checked");
      assert.equal(
        consentBannerRoutes.has(pathname),
        ["/", "/login", "/register", "/forgot-password", "/contact"].includes(pathname),
      );
    }
  }
});

test("Public route readiness rejects errors, fallback content and missing legal paragraphs", async () => {
  const { verifyPublicContent } = require("./lighthouse-public-readiness.cjs");
  function pageWith({ visibleError = false, emptyLegal = false } = {}) {
    return {
      locator(selector) {
        return {
          first() {
            return this;
          },
          async waitFor() {},
          async textContent() {
            return emptyLegal && selector.endsWith(".section-text") ? "" : "Real content";
          },
          async count() {
            return visibleError && selector === '[role="alert"]:visible' ? 1 : 0;
          },
        };
      },
    };
  }
  await assert.rejects(
    verifyPublicContent(pageWith({ visibleError: true }), "/login", "consented"),
    /fallback or visible error/,
  );
  await assert.rejects(
    verifyPublicContent(pageWith({ emptyLegal: true }), "/terms", "first-visit"),
    /no published document body/,
  );
  await assert.rejects(
    verifyPublicContent(pageWith(), "/unknown", "first-visit"),
    /Missing public page readiness contract/,
  );
});
