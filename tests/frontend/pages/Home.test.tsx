import React from "react";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "../../src/pages/Home";
import * as api from "../../src/services/api";
import * as sessionApi from "../../src/services/sessionApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return {
    ...actual,
    getFeed: vi.fn(),
    getBillboard: vi.fn(),
    nodFeedItem: vi.fn(),
    unnodFeedItem: vi.fn(),
    listSessions: vi.fn(),
  };
});

vi.mock("../../src/services/sessionApi", async () => ({
  ...(await vi.importActual("../../src/services/sessionApi")),
  updateSession: vi.fn(),
}));

vi.mock("../../src/store/auth.store", () => ({
  useAuthStore: (
    selector: (state: { user: { id: string } | null; isAuthenticated: boolean }) => unknown,
  ) => selector({ user: { id: "user-1" }, isAuthenticated: true }),
}));
vi.mock("../../src/services/accountApi", () => ({ getCurrentUser: vi.fn() }));

const { apiErrorSpy } = vi.hoisted(() => ({
  apiErrorSpy: vi.fn(),
}));

vi.mock("../../src/utils/logger", () => ({
  logger: { apiError: apiErrorSpy },
}));

const mockedApi = {
  getFeed: vi.mocked(api.getFeed),
  getBillboard: vi.mocked(api.getBillboard),
  nodFeedItem: vi.mocked(api.nodFeedItem),
  listSessions: vi.mocked(api.listSessions),
};

const feedItem: api.FeedItem = {
  id: "feed-1",
  feedItemId: "feed-1",
  user: {
    id: "user-2",
    username: "athlete",
    displayName: "Athlete",
  },
  session: {
    id: "session-feed",
    title: "Tempo Strength",
    plannedAt: "2026-01-15T09:00:00.000Z",
    completedAt: "2026-01-15T10:00:00.000Z",
    exerciseCount: 3,
  },
  visibility: "public",
  createdAt: "2026-01-15T10:00:00.000Z",
  publishedAt: "2026-01-15T10:00:00.000Z",
  nodsCount: 4,
  commentsCount: 2,
  isNodded: false,
  isBookmarked: false,
};

const billboard: api.Billboard = {
  period: { start: "2026-01-01T00:00:00.000Z", end: "2026-02-01T00:00:00.000Z" },
  performances: [
    {
      ...feedItem,
      id: "feed-top",
      feedItemId: "feed-top",
      session: { ...feedItem.session, id: "session-top", title: "Month's Best Run" },
      rank: 1,
      periodNods: 7,
    },
  ],
  athleteOfMonth: {
    user: { id: "user-2", username: "athlete", displayName: "Athlete" },
    periodNods: 9,
  },
};

const sessions: api.SessionsListResponse = {
  data: [
    {
      id: "session-1",
      owner_id: "user-1",
      title: "Morning Strength",
      planned_at: "2026-01-14T09:00:00.000Z",
      planned_duration_min: 60,
      status: "completed",
      visibility: "private",
      completed_at: "2026-01-14T10:00:00.000Z",
      points: 12,
      exercise_count: 1,
    },
  ],
  total: 1,
  limit: 12,
  offset: 0,
};

describe("Home", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    mockedApi.getFeed.mockResolvedValue({
      items: [feedItem],
      total: 1,
      limit: 12,
      offset: 0,
    });
    mockedApi.getBillboard.mockResolvedValue(billboard);
    mockedApi.nodFeedItem.mockResolvedValue(undefined);
    listByStatus({});
    apiErrorSpy.mockClear();
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const NONE: api.SessionsListResponse = { data: [], total: 0, limit: 10, offset: 0 };
  /** The athlete's workouts per status; the completed ones are always there. */
  const listByStatus = (
    byStatus: Partial<Record<api.SessionListItem["status"], api.SessionListItem[]>>,
  ) =>
    mockedApi.listSessions.mockImplementation((query) => {
      if (query?.status === "completed") {
        return Promise.resolve(sessions);
      }
      const data = (query?.status && byStatus[query.status]) ?? [];
      return Promise.resolve({ ...NONE, data, total: data.length });
    });
  const workout = (
    id: string,
    title: string,
    status: api.SessionListItem["status"],
    planned_at: string,
  ): api.SessionListItem => ({
    ...sessions.data[0],
    id,
    title,
    status,
    planned_at,
    completed_at: null,
  });
  const Location = () => <p>{useLocation().pathname}</p>;
  const renderRoutes = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="*" element={<Location />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  /** Start is for a workout that is planned or already running (#290, ADR-069). */
  describe("Start", () => {
    const START = /workoutEditor\.actions\.start/;
    const CONTINUE = "sessionDetail.continue";

    it("isn't offered without a workout planned for today or in progress", async () => {
      renderHome();
      await waitFor(() =>
        expect(mockedApi.listSessions).toHaveBeenCalledWith(
          expect.objectContaining({ status: "planned" }),
        ),
      );
      expect(await screen.findByText("Morning Strength")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: START })).toBeNull();
      expect(screen.queryByRole("button", { name: CONTINUE })).toBeNull();
    });

    it("starts a workout planned for today, the earliest first", async () => {
      const [morning, evening] = [9, 18].map((hour) => {
        const time = new Date();
        time.setHours(hour, 0, 0, 0);
        return time.toISOString();
      });
      listByStatus({
        planned: [
          workout("late", "Evening run", "planned", evening),
          workout("early", "Leg day", "planned", morning),
        ],
      });
      vi.mocked(sessionApi.updateSession).mockResolvedValue({
        ...workout("early", "Leg day", "in_progress", morning),
        exercises: [],
      });
      renderRoutes();

      const buttons = await screen.findAllByRole("button", { name: START });
      expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
        "workoutEditor.actions.start: Leg day",
        "workoutEditor.actions.start: Evening run",
      ]);
      const query = mockedApi.listSessions.mock.calls.find(([q]) => q?.status === "planned")![0]!;
      expect(new Date(query.planned_from!).getTime()).toBeLessThanOrEqual(Date.parse(morning));
      expect(new Date(query.planned_to!).getTime()).toBeGreaterThan(Date.parse(evening));

      fireEvent.click(buttons[0]);
      expect(await screen.findByText("/start/early")).toBeInTheDocument();
      expect(sessionApi.updateSession).toHaveBeenCalledWith("early", { status: "in_progress" });
    });

    it("opens the workout even if starting it failed, where it can be started", async () => {
      listByStatus({
        planned: [workout("early", "Leg day", "planned", new Date().toISOString())],
      });
      vi.mocked(sessionApi.updateSession).mockRejectedValue(new Error("offline"));
      renderRoutes();
      fireEvent.click(await screen.findByRole("button", { name: START }));
      expect(await screen.findByText("/start/early")).toBeInTheDocument();
    });

    it("continues the workout in progress instead", async () => {
      const now = new Date().toISOString();
      listByStatus({
        in_progress: [workout("running", "Intervals", "in_progress", now)],
        planned: [workout("early", "Leg day", "planned", now)],
      });
      renderRoutes();
      const button = await screen.findByRole("button", { name: CONTINUE });
      expect(screen.queryByRole("button", { name: START })).toBeNull();
      fireEvent.click(button);
      expect(await screen.findByText("/start")).toBeInTheDocument();
    });
  });

  const renderHome = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Home />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it.each([
    ["homeSurface.actions.log", "/log"],
    ["homeSurface.actions.plan", "/calendar"],
    ["homeSurface.actions.journal", "/journal"],
  ])("opens the page behind %s (#288)", async (name, path) => {
    renderRoutes();
    fireEvent.click(screen.getByRole("button", { name }));
    expect(await screen.findByText(path)).toBeInTheDocument();
  });

  it("renders the production Home contract", async () => {
    renderHome();

    const home = screen.getByRole("region", { name: "homeSurface.title" });
    expect(home).toHaveAttribute("data-app-surface", "home");
    expect(screen.getByRole("heading", { level: 1, name: "homeSurface.title" })).toBeVisible();

    expect(screen.getByText("homeSurface.sections.recentActivity")).toBeInTheDocument();
    expect(screen.getByText("homeSurface.sections.billboard")).toBeInTheDocument();
    expect(screen.getByText("homeSurface.sections.newsFeed")).toBeInTheDocument();
    expect(screen.getByText("homeSurface.sections.previousActivities")).toBeInTheDocument();

    expect(await screen.findAllByText("Tempo Strength")).not.toHaveLength(0);
    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();

    expect(mockedApi.getFeed).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "public", sort: "date" }),
    );
    expect(mockedApi.getBillboard).toHaveBeenCalledWith({ limit: 10 });
    expect(mockedApi.listSessions).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
  });

  it("opens a previous workout's details", async () => {
    const DetailProbe = () => <div>details for {useParams().id}</div>;
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/sessions/:id" element={<DetailProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const previous = (await screen.findByText("Morning Strength")).closest(
      ".training-summary-card",
    ) as HTMLElement;
    fireEvent.click(within(previous).getByRole("button", { name: "sessionDetail.details" }));

    expect(await screen.findByText("details for session-1")).toBeInTheDocument();
  });

  it("opens a shared workout from the news feed in a dialog (MVP step 5)", async () => {
    renderHome();

    const newsFeed = screen
      .getByText("homeSurface.sections.newsFeed")
      .closest(".home-surface__feed") as HTMLElement;
    fireEvent.click(await within(newsFeed).findByRole("button", { name: "sessionDetail.details" }));

    const dialog = await screen.findByRole("dialog", { name: "Tempo Strength" });
    expect(
      within(dialog).getByRole("button", { name: "feedWorkout.copy.confirm" }),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "common.close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the monthly Billboard: the athlete of the month and ranked performances (ADR-053)", async () => {
    renderHome();

    const board = screen
      .getByText("homeSurface.sections.billboard")
      .closest(".home-surface__billboard") as HTMLElement;

    expect(await within(board).findByText("homeSurface.billboard.athleteOfMonth")).toBeVisible();
    expect(within(board).getByText("Athlete")).toBeInTheDocument();
    expect(within(board).getByText("Month's Best Run")).toBeInTheDocument();
    expect(within(board).getByText("homeSurface.billboard.rank")).toBeInTheDocument();
    expect(within(board).getAllByRole("listitem")).toHaveLength(1);
  });

  it("gives a nod to another athlete's performance from its card (ADR-053)", async () => {
    renderHome();

    const newsFeed = screen
      .getByText("homeSurface.sections.newsFeed")
      .closest(".home-surface__feed") as HTMLElement;
    const nod = await within(newsFeed).findByRole("button", { name: "homeSurface.news.addNod" });
    expect(nod).toHaveAttribute("aria-pressed", "false");
    expect(nod).toHaveTextContent("4");

    fireEvent.click(nod);

    await waitFor(() => expect(mockedApi.nodFeedItem).toHaveBeenCalledWith("feed-1"));
    const nodded = within(newsFeed).getByRole("button", { name: "homeSurface.news.removeNod" });
    expect(nodded).toHaveAttribute("aria-pressed", "true");
    expect(nodded).toHaveTextContent("5");
  });

  it("shows the count without a nod action on the athlete's own performance", async () => {
    mockedApi.getFeed.mockResolvedValue({
      items: [{ ...feedItem, user: { ...feedItem.user, id: "user-1" } }],
      total: 1,
      limit: 12,
      offset: 0,
    });

    renderHome();

    const newsFeed = screen
      .getByText("homeSurface.sections.newsFeed")
      .closest(".home-surface__feed") as HTMLElement;
    expect(await within(newsFeed).findByText("homeSurface.news.nods")).toBeInTheDocument();
    expect(
      within(newsFeed).queryByRole("button", { name: "homeSurface.news.addNod" }),
    ).not.toBeInTheDocument();
  });

  it("renders unpublished community workouts with username and workout fallbacks", async () => {
    mockedApi.getFeed.mockResolvedValue({
      items: [
        {
          ...feedItem,
          user: { ...feedItem.user, displayName: "" },
          session: { ...feedItem.session, title: "", notes: "" },
          publishedAt: null,
          commentsCount: 0,
        },
      ],
      total: 1,
      limit: 12,
      offset: 0,
    });

    renderHome();

    expect((await screen.findAllByText("homeSurface.session.workout")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("homeSurface.news.unpublished")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("homeSurface.news.sharedBy")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("A")).length).toBeGreaterThan(0);
  });

  it("renders community workout notes instead of the default shared-by message", async () => {
    mockedApi.getFeed.mockResolvedValue({
      items: [
        {
          ...feedItem,
          session: { ...feedItem.session, notes: "Focused on controlled tempo" },
        },
      ],
      total: 1,
      limit: 12,
      offset: 0,
    });

    renderHome();

    expect((await screen.findAllByText("Focused on controlled tempo")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("Tempo Strength")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText("A")).length).toBeGreaterThan(0);
  });

  it("shows API error states and logs them", async () => {
    mockedApi.getFeed.mockRejectedValue(new Error("feed failed"));
    mockedApi.getBillboard.mockRejectedValue(new Error("billboard failed"));
    mockedApi.listSessions.mockRejectedValue(new Error("sessions failed"));

    renderHome();

    expect(await screen.findByText("homeSurface.errors.news")).toBeInTheDocument();
    expect(await screen.findByText("homeSurface.errors.billboard")).toBeInTheDocument();
    expect(await screen.findByText("homeSurface.errors.activities")).toBeInTheDocument();

    await waitFor(() => {
      expect(apiErrorSpy).toHaveBeenCalledTimes(3);
    });
  });

  it("refetches a failed Home source from its retry action", async () => {
    mockedApi.getFeed.mockRejectedValueOnce(new Error("feed failed"));
    renderHome();

    const retryButtons = await screen.findAllByRole("button", { name: "actions.retry" });
    mockedApi.getFeed.mockResolvedValue({
      items: [feedItem],
      total: 1,
      limit: 12,
      offset: 0,
    });

    fireEvent.click(retryButtons[0]);

    await waitFor(() => {
      expect(mockedApi.getFeed.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it("shows empty states without fabricating data", async () => {
    mockedApi.getFeed.mockResolvedValue({
      items: [],
      total: 0,
      limit: 12,
      offset: 0,
    });
    mockedApi.getBillboard.mockResolvedValue({
      ...billboard,
      performances: [],
      athleteOfMonth: null,
    });
    mockedApi.listSessions.mockResolvedValue({
      data: [],
      total: 0,
      limit: 12,
      offset: 0,
    });

    renderHome();

    expect(await screen.findByText("homeSurface.empty.news")).toBeInTheDocument();
    expect(await screen.findByText("homeSurface.empty.billboard")).toBeInTheDocument();
    expect(await screen.findByText("homeSurface.empty.activities")).toBeInTheDocument();
  });
});
