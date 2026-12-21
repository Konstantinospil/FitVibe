import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

// Mock the modules that will be dynamically imported
vi.mock("../../src/public/login-shell", () => ({
  default: vi.fn(),
}));

vi.mock("../../src/main", () => ({
  default: vi.fn(),
}));

const { prefetchProtectedEntry } = vi.hoisted(() => ({ prefetchProtectedEntry: vi.fn() }));
vi.mock("../../src/routes/protectedPageLoaders", () => ({ prefetchProtectedEntry }));

const { loadAppStrings } = vi.hoisted(() => ({
  loadAppStrings: vi.fn(() => Promise.resolve()),
}));
vi.mock("../../src/i18n/appStrings", () => ({ loadAppStrings }));

const originalLocation = window.location;
const originalSessionStorage = window.sessionStorage;

let mockReplace: ReturnType<typeof vi.fn>;

const setWindowPath = (path: string) => {
  mockReplace = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...originalLocation,
      pathname: path,
      toString: () => path,
      replace: mockReplace,
      assign: vi.fn(),
    },
  });
};

const setSessionFlag = (flag?: string) => {
  const store = new Map<string, string>();
  if (flag) {
    store.set("fitvibe:auth", flag);
  }
  Object.defineProperty(window, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      length: store.size,
    } satisfies Storage,
  });
};

const importBootstrap = async () => {
  await import("../../src/bootstrap");
};

describe("bootstrap entrypoint", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      value: originalSessionStorage,
    });
    document.body.innerHTML = "";
  });

  it("prefetches authenticated route code for the current page when a session exists (#634)", async () => {
    prefetchProtectedEntry.mockClear();
    setSessionFlag("1");
    setWindowPath("/Dashboard/");

    await importBootstrap();

    expect(prefetchProtectedEntry).toHaveBeenCalledWith("/dashboard");
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("registers SSR-inlined CSS before loading the app, so it is not downloaded again (#634)", async () => {
    setSessionFlag(undefined);
    setWindowPath("/terms");
    const style = document.createElement("style");
    style.dataset.href = "/assets/css/main-abc.css";
    document.head.appendChild(style);

    try {
      await importBootstrap();

      const link = document.head.querySelector<HTMLLinkElement>(
        'link[rel="stylesheet"][href="/assets/css/main-abc.css"]',
      );
      expect(link).not.toBeNull();
      expect(link?.hasAttribute("disabled")).toBe(true);
    } finally {
      document.head.innerHTML = "";
    }
  });

  it("requests the English app strings before the page's code when a session exists (#634)", async () => {
    prefetchProtectedEntry.mockClear();
    loadAppStrings.mockClear();
    setSessionFlag("1");
    setWindowPath("/settings");

    await importBootstrap();
    await Promise.resolve();

    expect(loadAppStrings).toHaveBeenCalledWith("en");
    expect(prefetchProtectedEntry).toHaveBeenCalledWith("/settings");
    expect(loadAppStrings.mock.invocationCallOrder[0]).toBeLessThan(
      prefetchProtectedEntry.mock.invocationCallOrder[0],
    );
  });

  it("does not prefetch authenticated route code without a session (#634)", async () => {
    prefetchProtectedEntry.mockClear();
    loadAppStrings.mockClear();
    setSessionFlag(undefined);
    setWindowPath("/terms");

    await importBootstrap();
    await Promise.resolve();

    expect(prefetchProtectedEntry).not.toHaveBeenCalled();
    expect(loadAppStrings).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated users away from private routes", async () => {
    setSessionFlag(undefined);
    setWindowPath("/sessions");

    await importBootstrap();

    // Verify the important behavior: redirect to login
    expect(mockReplace).toHaveBeenCalledWith("/login");
  });

  it("loads the login shell on the static public login route", async () => {
    setSessionFlag(undefined);
    setWindowPath("/login");

    await importBootstrap();

    // Wait for dynamic import to complete (void import is fire-and-forget)
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Verify the important behavior: no redirect should happen
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("initializes the SPA without removing the shell before React takes ownership", async () => {
    setSessionFlag("1");
    setWindowPath("/dashboard");
    const shell = document.createElement("div");
    shell.id = "login-shell";
    document.body.appendChild(shell);

    await importBootstrap();

    // Wait for the fire-and-forget main import to resolve. main.tsx is mocked in
    // this test, so the shell should remain until the real React mount replaces it.
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(document.getElementById("login-shell")).toBe(shell);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("normalizes paths with trailing slashes", async () => {
    setSessionFlag(undefined);
    setWindowPath("/sessions/");

    await importBootstrap();

    // Should redirect because normalized path is not in PUBLIC_ROUTES
    expect(mockReplace).toHaveBeenCalledWith("/login");
  });

  it("handles all public routes correctly", async () => {
    const publicRoutes = [
      "/",
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/login/verify-2fa",
      "/verify",
      "/terms",
      "/privacy",
      "/terms-reacceptance",
    ];

    for (const route of publicRoutes) {
      setSessionFlag(undefined);
      setWindowPath(route);
      mockReplace = vi.fn();

      await importBootstrap();
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockReplace).not.toHaveBeenCalled();
    }
  });

  it("handles missing sessionStorage gracefully", async () => {
    setWindowPath("/dashboard");
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      value: undefined,
    });

    await importBootstrap();

    // Should redirect because hasSessionFlag returns false when sessionStorage is undefined
    expect(mockReplace).toHaveBeenCalledWith("/login");
  });

  it("handles case-insensitive path matching", async () => {
    setSessionFlag(undefined);
    setWindowPath("/LOGIN");

    // Ensure requestIdleCallback is properly set up or removed
    const originalIdleCallback = window.requestIdleCallback;
    if (originalIdleCallback) {
      // If it exists, make sure it's a function
      (window as { requestIdleCallback?: typeof originalIdleCallback }).requestIdleCallback =
        originalIdleCallback;
    } else {
      // If it doesn't exist, remove it to trigger setTimeout fallback
      delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
    }

    await importBootstrap();

    // Should not redirect because path is normalized to lowercase
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
