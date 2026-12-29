import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Dashboard from "../../src/pages/Dashboard";
import * as vibeApi from "../../src/lib/vibeform/api";
import { VIBE_KEYS } from "../../src/constants/vibes";
import * as api from "../../src/services/api";
import { cleanupQueryClient, createTestQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { value?: string; count?: number; defaultValue?: string }) => {
      if (options?.defaultValue) {
        return options.defaultValue;
      }
      const detail = options?.value ?? options?.count;
      return detail === undefined ? key : `${key}:${detail}`;
    },
    i18n: { language: "en" },
  }),
}));

vi.mock("../../src/lib/vibeform/api", () => ({ getMyVibeformProfile: vi.fn() }));
vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return {
    ...actual,
    getUserBadges: vi.fn(),
    getVibeStandings: vi.fn(),
    getLeaderboard: vi.fn(),
    getCurrentUser: vi.fn(),
    listFollows: vi.fn(),
  };
});
vi.mock("../../src/lib/vibeform/components/VibeformRenderer", () => ({
  VibeformRenderer: ({ profile }: { profile: { preferences: { templateCode: string } } }) => (
    <div>vibeform:{profile.preferences.templateCode}</div>
  ),
}));

const profile = {
  preferences: {
    templateCode: "flow" as const,
    templateVersion: 1,
    bodyProfile: "balanced" as const,
    motionEnabled: true,
    useBodyMeasurements: false,
  },
  metrics: {
    intelligence: 0.4,
    regeneration: 0.5,
    agility: 0.6,
    explosivity: 0.7,
    endurance: 0.8,
    strength: 0.9,
    upperBodyLoad: 0.5,
    lowerBodyLoad: 0.5,
    bmi: null,
    heightCm: null,
  },
  calculationVersion: "v1",
  calculatedAt: "2026-10-04T00:00:00.000Z",
};

const standings = VIBE_KEYS.map((vibe, index) => ({
  vibe,
  level: index + 0.44,
  points: index * 100,
  last_trained_at: index === 0 ? null : "2026-10-03T08:00:00.000Z",
}));

describe("Dashboard", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.mocked(vibeApi.getMyVibeformProfile).mockResolvedValue(profile);
    vi.mocked(api.getVibeStandings).mockResolvedValue(standings);
    vi.mocked(api.getLeaderboard).mockResolvedValue({ leaderboard: [], viewer: null });
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: "me",
      username: "me",
      displayName: "Me",
    });
    vi.mocked(api.listFollows).mockResolvedValue({ users: [], total: 0 });
    vi.mocked(api.getUserBadges).mockResolvedValue({
      badges: [
        {
          id: "b1",
          code: "first",
          name: "First badge",
          description: "Earned",
          category: "milestone",
          priority: 1,
          criteria: {},
          earnedAt: "2026-10-04T00:00:00.000Z",
        },
      ],
      total: 1,
    });
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const renderDashboard = () =>
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <Dashboard />
        </QueryClientProvider>
      </MemoryRouter>,
    );

  it("renders the persisted Vibeform profile and earned badges", async () => {
    renderDashboard();
    expect(await screen.findByText("vibeform:flow")).toBeInTheDocument();
    expect(screen.getByText("First badge")).toBeInTheDocument();
    for (const [name, path] of [
      ["dashboard.pointsHistoryLink", "/points"],
      ["dashboard.socialLink", "/social"],
      ["badges.all", "/badges"],
    ]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", path);
    }
  });

  it("keeps loading text and the Vibeform in the same reserved frame (#634 CLS)", async () => {
    let resolveProfile!: (value: typeof profile) => void;
    vi.mocked(vibeApi.getMyVibeformProfile).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveProfile = resolve;
      }),
    );
    renderDashboard();

    const frame = screen.getByTestId("vibeform-frame");
    expect(frame).toHaveClass("vibeform-frame");
    expect(frame).toContainElement(screen.getByText("dashboard.loadingVibeform"));

    resolveProfile(profile);
    expect(await screen.findByText("vibeform:flow")).toBeInTheDocument();
    // Same element, so the box reserved during loading is the one the figure fills.
    expect(screen.getByTestId("vibeform-frame")).toBe(frame);
    expect(frame).toContainElement(screen.getByText("vibeform:flow"));
  });

  it("shows every Vibe's level and points, and details the selected one", async () => {
    renderDashboard();
    await screen.findByText("vibeform:flow");
    const name = (vibe: string, level: string, points: number) =>
      `vibes.${vibe}.name dashboard.vibeLevel:${level} homeSurface.session.points:${points}`;

    expect(screen.getAllByRole("button", { name: /dashboard\.vibeLevel/ })).toHaveLength(6);
    // Strength is selected first and was never trained.
    expect(screen.getByText("dashboard.neverTrained")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: name("endurance", "2.4", 200) }));

    expect(
      screen.getByRole("button", { name: name("endurance", "2.4", 200), pressed: true }),
    ).toBeInTheDocument();
    expect(screen.getByText("dashboard.lastTrained")).toBeInTheDocument();
    expect(vibeApi.getMyVibeformProfile).toHaveBeenCalledTimes(1);
  });

  it("exposes a non-scoring fitness-test entry point", async () => {
    renderDashboard();
    await screen.findByText("vibeform:flow");
    fireEvent.click(screen.getByRole("button", { name: "dashboard.fitnessTestAction" }));
    expect(screen.getByText("dashboard.fitnessTestPending")).toBeInTheDocument();
  });

  it("retries a failed Vibeform request", async () => {
    vi.mocked(vibeApi.getMyVibeformProfile)
      .mockRejectedValueOnce(new Error("failed"))
      .mockResolvedValueOnce(profile);
    renderDashboard();
    const retry = await screen.findByRole("button", { name: "actions.retry" });
    // The page keeps its heading while the Vibeform is unavailable (issue 348).
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByText("vibeform:flow")).toBeInTheDocument());
  });
});

export {};
