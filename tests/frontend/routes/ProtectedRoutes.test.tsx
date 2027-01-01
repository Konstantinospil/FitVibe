import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter, Outlet } from "react-router-dom";
import ProtectedRoutes from "../../../apps/frontend/src/routes/ProtectedRoutes";
import { LARGEST_PAINT_QUIET_MS } from "../../../apps/frontend/src/hooks/useAfterLargestPaint";
import { useAuth } from "../../../apps/frontend/src/contexts/AuthContext";
import {
  DEHYDRATED_STATE_ELEMENT_ID,
  serializeDehydratedState,
} from "../../../apps/frontend/src/ssr/dehydratedState";

const suspenseExperiment = vi.hoisted(() => ({
  guardMounts: vi.fn(),
  guardUnmounts: vi.fn(),
  suspendHome: false,
  homePromise: Promise.resolve(),
  failInsights: false,
}));

vi.mock("../../../apps/frontend/src/contexts/AuthContext");
vi.mock("../../../apps/frontend/src/i18n/config", () => ({
  default: { changeLanguage: vi.fn().mockResolvedValue(undefined), t: (key: string) => key },
  ensurePageStringsLoaded: vi.fn().mockResolvedValue(undefined),
  ensurePrivateTranslationsLoaded: vi.fn().mockResolvedValue(undefined),
  loadLanguageTranslations: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../../apps/frontend/src/services/api", () => ({
  getUserPreferences: vi.fn().mockResolvedValue({
    language: "de",
    measurementSystem: "metric",
    bodyWeightUnit: "kg",
    loadUnit: "kg",
  }),
}));

const fontLoaderMock = vi.hoisted(() => ({
  loadPublicFonts: vi.fn(),
  loadAppFonts: vi.fn(),
}));
vi.mock("../../../apps/frontend/src/utils/fontLoader", () => fontLoaderMock);
vi.mock("../../../apps/frontend/src/components/ProtectedRoute", () => ({
  default: () => {
    React.useEffect(() => {
      suspenseExperiment.guardMounts();
      return () => suspenseExperiment.guardUnmounts();
    }, []);
    return <Outlet />;
  },
}));

vi.mock("../../../apps/frontend/src/layouts/MainLayout", () => ({
  default: () => (
    <div data-testid="main-layout">
      <Outlet />
    </div>
  ),
}));

vi.mock("../../../apps/frontend/src/pages/Home", () => ({
  default: () => {
    if (suspenseExperiment.suspendHome) {
      throw suspenseExperiment.homePromise;
    }
    return <div>Home Page</div>;
  },
}));

vi.mock("../../../apps/frontend/src/pages/SessionDetail", () => ({
  default: () => <div>Session Detail Page</div>,
}));
vi.mock("../../../apps/frontend/src/pages/StartWorkout", () => ({
  default: () => <div>Start Workout Page</div>,
}));
vi.mock("../../../apps/frontend/src/pages/LiveWorkout", () => ({
  default: () => <div>Live Workout Page</div>,
}));
vi.mock("../../../apps/frontend/src/pages/Log", () => ({
  default: () => <div>Log Page</div>,
}));
vi.mock("../../../apps/frontend/src/pages/Calendar", () => ({
  default: () => <div>Calendar Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/Insights", () => ({
  default: () => {
    if (suspenseExperiment.failInsights) {
      throw new Error("Cannot read properties of undefined (reading 'map')");
    }
    return <div>Insights Page</div>;
  },
}));
vi.mock("../../../apps/frontend/src/pages/Library", () => ({
  default: () => <div>Library Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/Dashboard", () => ({
  default: () => <div>Dashboard Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/Settings", () => ({
  default: () => <div>Settings Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/AppSurfacePlaceholder", () => ({
  default: ({ title }: { title: string }) => <div>{title} Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/Terms", () => ({
  default: () => <div>Terms Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/Privacy", () => ({
  default: () => <div>Privacy Page</div>,
}));

vi.mock("../../../apps/frontend/src/pages/TermsReacceptance", () => ({
  default: () => <div>Terms Reacceptance Page</div>,
}));

describe("ProtectedRoutes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    suspenseExperiment.suspendHome = false;
    suspenseExperiment.homePromise = Promise.resolve();
    suspenseExperiment.failInsights = false;
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "user-1", username: "test", email: "test@example.com" },
      isAuthenticated: true,
      signIn: vi.fn(),
      signOut: vi.fn(),
      updateUser: vi.fn(),
    } as ReturnType<typeof useAuth>);
  });

  const renderRoute = (route: string, dehydratedState?: unknown) =>
    render(
      <MemoryRouter initialEntries={[route]}>
        <ProtectedRoutes dehydratedState={dehydratedState as never} />
      </MemoryRouter>,
    );

  it("renders without crashing", () => {
    renderRoute("/");
    expect(document.body).toBeInTheDocument();
  });

  it("does not remount the authorization guard when a nested page suspends", async () => {
    // Negative control for #634: with one shared outer Suspense boundary,
    // the guard is discarded when a nested page first suspends.
    let releaseHome!: () => void;
    suspenseExperiment.homePromise = new Promise<void>((resolve) => {
      releaseHome = resolve;
    });
    suspenseExperiment.suspendHome = true;

    renderRoute("/");
    await waitFor(() => {
      expect(suspenseExperiment.guardMounts).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText("Home Page")).not.toBeInTheDocument();
    expect(suspenseExperiment.guardUnmounts).not.toHaveBeenCalled();
    // The pending page shows a content-area fallback inside the layout rather
    // than replacing the layout (and guard) with a full-screen fallback.
    expect(screen.getByTestId("main-layout")).toContainElement(screen.getByRole("status"));

    await act(async () => {
      suspenseExperiment.suspendHome = false;
      releaseHome();
    });
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
    expect(suspenseExperiment.guardMounts).toHaveBeenCalledTimes(1);
    expect(suspenseExperiment.guardUnmounts).not.toHaveBeenCalled();
  });

  it("registers web fonts only after the protected content has rendered", async () => {
    const { ensurePrivateTranslationsLoaded } =
      await import("../../../apps/frontend/src/i18n/config");
    let finishTranslations!: () => void;
    vi.mocked(ensurePrivateTranslationsLoaded).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishTranslations = resolve;
      }),
    );

    renderRoute("/");
    // Downloads that start before that paint sit on the LCP critical path.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fontLoaderMock.loadPublicFonts).not.toHaveBeenCalled();
    expect(fontLoaderMock.loadAppFonts).not.toHaveBeenCalled();

    await act(async () => {
      finishTranslations();
    });
    await waitFor(() => {
      expect(fontLoaderMock.loadPublicFonts).toHaveBeenCalledTimes(1);
      expect(fontLoaderMock.loadAppFonts).toHaveBeenCalledTimes(1);
    });
  });

  it("imports the font loader only once the largest paint has settled", async () => {
    // A browser that reports LCP candidates: the loader chunk waits for them to stop.
    class LargestPaintObserver {
      static supportedEntryTypes = ["largest-contentful-paint"];
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("PerformanceObserver", LargestPaintObserver);
    try {
      renderRoute("/");
      await new Promise((resolve) => setTimeout(resolve, LARGEST_PAINT_QUIET_MS / 2));
      expect(fontLoaderMock.loadPublicFonts).not.toHaveBeenCalled();
      await waitFor(
        () => {
          expect(fontLoaderMock.loadPublicFonts).toHaveBeenCalledTimes(1);
          expect(fontLoaderMock.loadAppFonts).toHaveBeenCalledTimes(1);
        },
        { timeout: LARGEST_PAINT_QUIET_MS * 2 },
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("loads private translations on mount", async () => {
    const { ensurePrivateTranslationsLoaded } =
      await import("../../../apps/frontend/src/i18n/config");

    renderRoute("/");

    await waitFor(() => {
      expect(ensurePrivateTranslationsLoaded).toHaveBeenCalled();
    });
  });

  it("loads the signed-in account language before displaying protected content", async () => {
    const { getUserPreferences } = await import("../../../apps/frontend/src/services/api");
    const { default: i18n, loadLanguageTranslations } =
      await import("../../../apps/frontend/src/i18n/config");
    let resolvePreferences!: (value: {
      language: "el";
      measurementSystem: "metric";
      bodyWeightUnit: "kg";
      loadUnit: "kg";
    }) => void;
    vi.mocked(getUserPreferences).mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePreferences = resolve;
      }),
    );

    renderRoute("/");
    expect(screen.queryByText("Home Page")).not.toBeInTheDocument();
    resolvePreferences({
      language: "el",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });

    await waitFor(() => {
      expect(loadLanguageTranslations).toHaveBeenCalledWith("el");
      expect(i18n.changeLanguage).toHaveBeenCalledWith("el");
    });
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("starts preferences retrieval without waiting for private translation loading", async () => {
    const { ensurePrivateTranslationsLoaded } =
      await import("../../../apps/frontend/src/i18n/config");
    const { getUserPreferences } = await import("../../../apps/frontend/src/services/api");

    let resolveTranslations!: () => void;
    vi.mocked(ensurePrivateTranslationsLoaded).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveTranslations = resolve;
      }),
    );

    renderRoute("/");
    // Regression: the previous sequential awaits blocked this request entirely.
    expect(getUserPreferences).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Home Page")).not.toBeInTheDocument();

    resolveTranslations();
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("waits for private translations even when preferences fail early", async () => {
    const { ensurePrivateTranslationsLoaded } =
      await import("../../../apps/frontend/src/i18n/config");
    const { getUserPreferences } = await import("../../../apps/frontend/src/services/api");

    let resolveTranslations!: () => void;
    vi.mocked(ensurePrivateTranslationsLoaded).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveTranslations = resolve;
      }),
    );
    vi.mocked(getUserPreferences).mockRejectedValueOnce(new Error("Unavailable"));

    renderRoute("/");
    await waitFor(() => {
      expect(getUserPreferences).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText("Home Page")).not.toBeInTheDocument();

    resolveTranslations();
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("still renders private routes when account preferences cannot be loaded", async () => {
    const { getUserPreferences } = await import("../../../apps/frontend/src/services/api");
    const { default: i18n } = await import("../../../apps/frontend/src/i18n/config");
    vi.mocked(getUserPreferences).mockRejectedValueOnce(new Error("Unavailable"));

    renderRoute("/");
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
    expect(i18n.changeLanguage).not.toHaveBeenCalled();
  });

  it("contains a page that fails to render inside the layout", async () => {
    suspenseExperiment.failInsights = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    renderRoute("/insights");

    const layout = await screen.findByTestId("main-layout");
    await waitFor(() =>
      expect(layout.querySelector('[data-component="error-boundary"]')).toBeInTheDocument(),
    );
    expect(screen.queryByText(/reading 'map'/)).not.toBeInTheDocument();
  });

  it("renders Home at the authenticated root", async () => {
    renderRoute("/");
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("renders the protected session-detail route", async () => {
    renderRoute("/sessions/example-session");
    expect(await screen.findByText("Session Detail Page")).toBeInTheDocument();
  });

  it("renders the protected manual Log route", async () => {
    renderRoute("/log");
    expect(await screen.findByText("Log Page")).toBeInTheDocument();
  });

  it("renders the start page without a workout", async () => {
    renderRoute("/start");
    expect(await screen.findByText("Start Workout Page")).toBeInTheDocument();
  });

  it("renders the protected live workout route", async () => {
    renderRoute("/start/example-session");
    expect(await screen.findByText("Live Workout Page")).toBeInTheDocument();
  });

  it("renders Calendar at the active calendar route", async () => {
    renderRoute("/calendar");
    expect(await screen.findByText("Calendar Page")).toBeInTheDocument();
  });

  it.each([
    ["/insights", "Insights Page"],
    ["/library", "Library Page"],
    ["/dashboard", "Dashboard Page"],
    ["/settings", "Settings Page"],
  ])("renders canonical app route %s", async (route, expectedText) => {
    renderRoute(route);
    expect(await screen.findByText(expectedText)).toBeInTheDocument();
  });

  it.each([
    "/sessions",
    "/planner",
    "/logger/session-123",
    "/feed",
    "/profile",
    "/exercises",
    "/admin",
    "/admin/reports",
    "/admin/users",
    "/admin/system",
    "/unknown-route",
  ])("redirects retired route %s to Home", async (route) => {
    renderRoute(route);
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("renders Terms", async () => {
    renderRoute("/terms");
    expect(await screen.findByText("Terms Page")).toBeInTheDocument();
  });

  it("renders Privacy", async () => {
    renderRoute("/privacy");
    expect(await screen.findByText("Privacy Page")).toBeInTheDocument();
  });

  it("renders TermsReacceptance", async () => {
    renderRoute("/terms-reacceptance");
    expect(await screen.findByText("Terms Reacceptance Page")).toBeInTheDocument();
  });

  it("redirects /login to Home for authenticated users", async () => {
    renderRoute("/login");
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("renders while private translations are loading", () => {
    renderRoute("/");
    expect(document.body).toBeInTheDocument();
  });

  it("uses dehydrated state supplied by props", async () => {
    const dehydratedState = { queries: [{ queryKey: ["test"], state: { data: "test" } }] };
    renderRoute("/", dehydratedState);
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
  });

  it("consumes inert dehydrated state from the document when no prop is supplied", async () => {
    const dehydratedState = {
      queries: [{ queryKey: ["test"], state: { data: "test" } }],
      mutations: [],
    };
    const template = document.createElement("template");
    template.id = DEHYDRATED_STATE_ELEMENT_ID;
    template.content.textContent = serializeDehydratedState(dehydratedState as never);
    document.body.appendChild(template);

    renderRoute("/");
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
    expect(document.getElementById(DEHYDRATED_STATE_ELEMENT_ID)).toBeNull();
  });

  it("prefers prop dehydrated state without consuming document state", async () => {
    const propState = {
      queries: [{ queryKey: ["prop"], state: { data: "prop" } }],
      mutations: [],
    };
    const documentState = {
      queries: [{ queryKey: ["document"], state: { data: "document" } }],
      mutations: [],
    };
    const template = document.createElement("template");
    template.id = DEHYDRATED_STATE_ELEMENT_ID;
    template.content.textContent = serializeDehydratedState(documentState as never);
    document.body.appendChild(template);

    renderRoute("/", propState);
    expect(await screen.findByText("Home Page")).toBeInTheDocument();
    expect(document.getElementById(DEHYDRATED_STATE_ELEMENT_ID)).not.toBeNull();

    template.remove();
  });
});
