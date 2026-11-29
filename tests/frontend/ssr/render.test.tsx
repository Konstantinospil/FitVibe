/**
 * SSR render tests
 * Tests server-side rendering functionality
 */

import React from "react";
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import type * as NodeFs from "node:fs";
import { SSR_LEGAL_DOCUMENT_TIMEOUT_MS, renderPage } from "../../src/ssr/render.js";

// Mock dependencies
const { prefetchQuery } = vi.hoisted(() => ({
  prefetchQuery: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("react-dom/server", () => ({
  renderToString: vi.fn(() => "<div>Rendered App</div>"),
}));

vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual("@tanstack/react-query");
  return {
    ...actual,
    QueryClientProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    dehydrate: vi.fn(() => ({ queries: [] })),
  };
});

vi.mock("../../src/routes/Router.js", () => ({
  Router: ({ location }: { location: string }) => <div>Router: {location}</div>,
}));

vi.mock("../../src/contexts/ToastContext.js", () => ({
  ToastProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../../src/lib/queryClient.js", () => ({
  createQueryClient: vi.fn(() => ({
    prefetchQuery,
  })),
}));

vi.mock("../../src/services/api.js", () => ({
  listSessions: vi.fn(),
  listExercises: vi.fn(),
  getProgressSummary: vi.fn(),
  getProgressTrends: vi.fn(),
  getPersonalRecords: vi.fn(),
  getFeed: vi.fn(),
}));

const mockI18n = {
  isInitialized: true,
  language: "en",
  changeLanguage: vi.fn(),
  t: vi.fn(
    (key: string) =>
      ({
        "seo.title": "FitVibe – Plan, Log & Share Your Training",
        "seo.description": "Plan, log, and share your training sessions.",
      })[key as "seo.title" | "seo.description"] ?? key,
  ),
  on: vi.fn(),
};

vi.mock("../../src/i18n/config.js", () => ({
  default: mockI18n,
  minimalTranslationsReady: Promise.resolve(),
}));

// Mock node:fs
vi.mock("node:fs", async (importOriginal) => {
  const actual = (await importOriginal()) as typeof NodeFs;
  return {
    ...actual,
    readFileSync: vi.fn(
      () =>
        '<html><head></head><body><div id="root"></div><script type="module" src="/src/bootstrap.ts"></script></body></html>',
    ),
    existsSync: vi.fn(() => false),
  };
});

vi.mock("node:path", async (importOriginal) => {
  const actual = await vi.importActual("node:path");
  return actual;
});

vi.mock("node:url", async (importOriginal) => {
  const actual = await vi.importActual("node:url");
  return actual;
});

describe("SSR render", () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it("should render page for home route", async () => {
    const html = await renderPage("/");

    expect(html).toContain("Rendered App");
    expect(html).toContain('id="fitvibe-react-query-state"');
    expect(html).not.toContain("window.__REACT_QUERY_STATE__");
    expect(html).toContain(
      '<meta property="og:title" content="FitVibe – Plan, Log &amp; Share Your Training" />',
    );
    expect(html).toContain(
      '<meta name="twitter:description" content="Plan, log, and share your training sessions." />',
    );
    expect(mockI18n.t).toHaveBeenCalledWith("seo.title");
    expect(mockI18n.t).toHaveBeenCalledWith("seo.description");
  });

  it("renders a legal page's published document into the HTML", async () => {
    prefetchQuery.mockClear();
    await renderPage("/terms");

    expect(prefetchQuery).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ["legal-document", "terms", "en"] }),
    );
  });

  it("doesn't let a slow legal document hold up the HTML", async () => {
    vi.useFakeTimers();
    try {
      prefetchQuery.mockClear();
      prefetchQuery.mockImplementationOnce(() => new Promise(() => undefined));
      const rendering = renderPage("/privacy");
      await vi.advanceTimersByTimeAsync(SSR_LEGAL_DOCUMENT_TIMEOUT_MS);

      await expect(rendering).resolves.toContain("Rendered App");
    } finally {
      vi.useRealTimers();
    }
  });

  it("should render page for sessions route", async () => {
    const html = await renderPage("/sessions");

    expect(html).toContain("Rendered App");
  });

  it("should render page for planner route", async () => {
    const html = await renderPage("/planner");

    expect(html).toContain("Rendered App");
  });

  it("should render page for insights route", async () => {
    const html = await renderPage("/insights");

    expect(html).toContain("Rendered App");
  });

  it("should render page for progress route", async () => {
    const html = await renderPage("/progress");

    expect(html).toContain("Rendered App");
  });

  it("should render page for feed route", async () => {
    const html = await renderPage("/feed");

    expect(html).toContain("Rendered App");
  });

  it("should render page for profile route", async () => {
    const html = await renderPage("/profile");

    expect(html).toContain("Rendered App");
  });

  it("should render page for settings route", async () => {
    const html = await renderPage("/settings");

    expect(html).toContain("Rendered App");
  });

  it("should handle non-prefetch routes", async () => {
    const html = await renderPage("/login");

    expect(html).toContain("Rendered App");
  });

  it("should handle routes with query strings", async () => {
    const html = await renderPage("/sessions?status=completed");

    expect(html).toContain("Rendered App");
  });

  it("should use development script in non-production", async () => {
    process.env.NODE_ENV = "development";
    const html = await renderPage("/");

    expect(html).toContain("/src/main.tsx");
  });

  it("should use fallback script when manifest missing in production", async () => {
    process.env.NODE_ENV = "production";
    const fs = await import("node:fs");
    vi.mocked(fs.existsSync).mockReset();
    vi.mocked(fs.existsSync).mockReturnValue(false);
    vi.mocked(fs.readFileSync).mockReset();
    vi.mocked(fs.readFileSync).mockReturnValue(
      '<html><head></head><body><div id="root"></div><script type="module" src="/src/bootstrap.ts"></script></body></html>',
    );

    const html = await renderPage("/");

    expect(html).toMatch(/src="\/assets\/js\/[^"]+\.js"/);
    expect(html).not.toContain("/assets/assets/");
  });

  it("should inject hashed assets from the Vite manifest", async () => {
    process.env.NODE_ENV = "production";
    const fs = await import("node:fs");
    vi.mocked(fs.existsSync).mockReset();
    vi.mocked(fs.existsSync).mockImplementation((path) => {
      const value = String(path);
      return value.includes("manifest.json") || value.endsWith(".css");
    });
    vi.mocked(fs.readFileSync).mockReset();
    vi.mocked(fs.readFileSync).mockImplementation((path) => {
      if (String(path).includes("manifest.json")) {
        return JSON.stringify({
          "src/main.tsx": {
            file: "assets/js/main-abc123.js",
            css: ["assets/css/index-def456.css"],
            isDynamicEntry: true,
          },
        });
      }
      if (String(path).endsWith(".css")) {
        return "h3{color:#fff}";
      }
      return '<html><head></head><body><div id="root"></div><script type="module" src="/src/bootstrap.ts"></script></body></html>';
    });

    const html = await renderPage("/login");

    expect(html).toMatch(/src="\/assets\/js\/[^"]+\.js"/);
    expect(html).not.toContain("/assets/assets/");
    // A manifest entry without static imports needs no hints.
    expect(html).not.toContain("modulepreload");
    if (html.includes("<style data-href=")) {
      expect(html).not.toMatch(/rel="stylesheet" href="\/assets\/css\//);
    }
  });

  it("hints the entry's imports beside the entry script and loads the session prefetch in <head>", async () => {
    process.env.NODE_ENV = "production";
    const fs = await import("node:fs");
    vi.mocked(fs.existsSync).mockReset();
    vi.mocked(fs.existsSync).mockReturnValue(true);
    vi.mocked(fs.readFileSync).mockReset();
    vi.mocked(fs.readFileSync).mockImplementation((path) => {
      if (String(path).includes("manifest.json")) {
        return JSON.stringify({
          "src/main.tsx": {
            file: "assets/js/main-abc123.js",
            isEntry: true,
            imports: ["_src-111.js", "_shared-222.js"],
            dynamicImports: ["src/routes/ProtectedRoutes.tsx"],
          },
          "_src-111.js": { file: "assets/js/src-111.js", imports: ["_shared-222.js"] },
          "_shared-222.js": { file: "assets/js/shared-222.js" },
          "src/routes/ProtectedRoutes.tsx": { file: "assets/js/ProtectedRoutes-333.js" },
          "src/utils/authenticatedPrefetch.ts": {
            file: "assets/js/sessionPrefetch-444.js",
            isEntry: true,
          },
        });
      }
      return '<html><head></head><body><div id="root"></div></body></html>';
    });

    const html = await renderPage("/login");
    const head = html.slice(0, html.indexOf("</head>"));
    const entry = html.indexOf('<script type="module" src="/assets/js/main-abc123.js"');

    expect(head).not.toContain("modulepreload");
    expect(entry).toBeGreaterThan(-1);
    for (const href of ["/assets/js/src-111.js", "/assets/js/shared-222.js"]) {
      const hint = html.indexOf(`<link rel="modulepreload" href="${href}" fetchpriority="low" />`);
      expect(hint).toBeGreaterThan(html.indexOf("</head>"));
      expect(hint).toBeLessThan(entry);
    }
    expect(html.match(/rel="modulepreload" href="\/assets\/js\/shared-222\.js"/g)).toHaveLength(1);
    // Lazy route chunks stay lazy.
    expect(html).not.toContain("ProtectedRoutes-333.js");
    // The import-free session prefetch runs from <head>, async.
    expect(head).toContain(
      '<script type="module" async src="/assets/js/sessionPrefetch-444.js"></script>',
    );
  });

  it("should handle manifest parse errors gracefully", async () => {
    process.env.NODE_ENV = "production";
    const fs = await import("node:fs");
    vi.mocked(fs.existsSync).mockReset();
    vi.mocked(fs.existsSync).mockReturnValue(true);
    vi.mocked(fs.readFileSync).mockReset();
    vi.mocked(fs.readFileSync).mockImplementation((path) => {
      if (String(path).includes("manifest.json")) {
        throw new Error("Parse error");
      }
      return '<html><head></head><body><div id="root"></div><script type="module" src="/src/bootstrap.ts"></script></body></html>';
    });

    const html = await renderPage("/");

    expect(html).toMatch(/<script type="module"/);
    expect(html).not.toContain("/assets/assets/");
  });

  it("should handle i18n initialization timeout", async () => {
    mockI18n.isInitialized = false;
    mockI18n.on.mockImplementation((event, callback) => {
      // Don't call callback - simulate timeout
      return mockI18n as any;
    });

    const html = await renderPage("/");

    expect(html).toContain("Rendered App");
    mockI18n.isInitialized = true;
  });

  it("should handle i18n language change", async () => {
    mockI18n.language = "de";

    const html = await renderPage("/");

    expect(mockI18n.changeLanguage).toHaveBeenCalledWith("en");
    expect(html).toContain("Rendered App");
    mockI18n.language = "en";
  });

  it("prefetches what Insights shows first, under the keys the page reads", async () => {
    prefetchQuery.mockClear();
    await renderPage("/insights");
    // The retired /progress route prefetches nothing.
    await renderPage("/progress?period=30");

    const queryKeys = prefetchQuery.mock.calls.map(([options]) => options.queryKey);
    expect(queryKeys).toEqual([
      ["progress", "summary", { period: 30 }],
      ["progress", "trends", { period: 30 }, "day"],
      ["progress", "records"],
    ]);
  });

  it("schedules public feed prefetch only for the feed route", async () => {
    prefetchQuery.mockClear();

    await renderPage("/feed");
    await renderPage("/profile");

    expect(prefetchQuery).toHaveBeenCalledTimes(1);
    expect(prefetchQuery.mock.calls[0]?.[0]?.queryKey).toEqual([
      "feed",
      { scope: "public", limit: 20, offset: 0 },
    ]);
  });

  it("replaces nested fallback root content without leaving nested shell markup behind", async () => {
    const fs = await import("node:fs");
    vi.mocked(fs.existsSync).mockReset();
    vi.mocked(fs.existsSync).mockReturnValue(false);
    vi.mocked(fs.readFileSync).mockReset();
    vi.mocked(fs.readFileSync).mockReturnValue(
      '<html><head></head><body><div id="root"><div><div>Old shell</div></div></div></body></html>',
    );

    const html = await renderPage("/login");

    expect(html).toContain('<div id="root"><div>Rendered App</div></div>');
    expect(html).not.toContain("Old shell");
  });
});
