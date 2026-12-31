import React from "react";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Insights from "../../src/pages/Insights";
import * as api from "../../src/services/api";
import * as accountApi from "../../src/services/accountApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

// Keys come back with their values, so the assertions see what was interpolated.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}(${Object.values(values).join("|")})` : key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return {
    ...actual,
    getProgressSummary: vi.fn(),
    getProgressTrends: vi.fn(),
    getPersonalRecords: vi.fn(),
    getPointsBalance: vi.fn(),
    getVibeBalance: vi.fn(),
    exportProgress: vi.fn(),
  };
});

vi.mock("../../src/services/accountApi", async () => {
  const actual = await vi.importActual("../../src/services/accountApi");
  return { ...actual, getUserPreferences: vi.fn() };
});

const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("../../src/utils/downloadBlob", () => ({ downloadBlob }));
vi.mock("../../src/utils/logger", () => ({ logger: { apiError: vi.fn() } }));

const mocked = {
  summary: vi.mocked(api.getProgressSummary),
  trends: vi.mocked(api.getProgressTrends),
  records: vi.mocked(api.getPersonalRecords),
  points: vi.mocked(api.getPointsBalance),
  vibeBalance: vi.mocked(api.getVibeBalance),
  exportProgress: vi.mocked(api.exportProgress),
};

const summary: api.ProgressSummary = {
  period: 30,
  from: "2026-10-30T12:00:00.000Z",
  to: "2026-11-29T12:00:00.000Z",
  sessions_completed: 4,
  total_reps: 120,
  total_volume: 5400,
  total_duration_min: 185,
  avg_volume_per_session: 1350,
  current_streak_days: 3,
};

const today = new Date();
const todayUtc = new Date(
  Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
).toISOString();

/** Always inside the last 30 days, whatever today is. */
const thisMonthUtc = new Date(
  Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
).toISOString();

const trends: api.ProgressTrends = {
  period: 30,
  from: new Date(Date.parse(todayUtc) - 30 * 86_400_000).toISOString(),
  to: todayUtc,
  group_by: "day",
  data: [{ date: todayUtc, sessions: 2, volume: 900 }],
};

const records: api.PersonalRecords = {
  data: [
    {
      exercise_id: "ex-1",
      exercise_name: "Back Squat",
      heaviest: { weight_kg: 100, reps: 5, achieved_at: "2026-11-20T08:30:00.000Z" },
      most_reps: { reps: 12, weight_kg: 60, achieved_at: "2026-11-18T08:30:00.000Z" },
    },
    {
      exercise_id: null,
      exercise_name: null,
      heaviest: null,
      most_reps: { reps: 15, weight_kg: null, achieved_at: "2026-11-21T07:00:00.000Z" },
    },
  ],
};

const VIBES = [
  "strength",
  "agility",
  "endurance",
  "explosivity",
  "intelligence",
  "regeneration",
] as const;

const vibeBalance: api.VibeBalance = {
  period: 30,
  from: summary.from,
  to: summary.to,
  sessions: 3,
  // Server order is not display order: the page sorts into the canonical order.
  vibes: [...VIBES].reverse().map((vibe) => ({
    vibe,
    share: vibe === "strength" ? 0.75 : vibe === "endurance" ? 0.25 : 0,
    sessions: vibe === "strength" ? 3 : vibe === "endurance" ? 1 : 0,
    level: vibe === "strength" ? 1240 : 1000,
    level_change: vibe === "strength" ? 40 : 0,
    form: vibe === "strength" ? 0.9 : vibe === "endurance" ? 0.5 : null,
    last_trained_at: vibe === "strength" ? summary.to : null,
  })),
};

describe("Insights", () => {
  let queryClient: QueryClient;

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Insights />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    mocked.summary.mockResolvedValue(summary);
    mocked.trends.mockResolvedValue(trends);
    mocked.records.mockResolvedValue(records);
    mocked.points.mockResolvedValue({ balance: 240, recent: [] });
    mocked.vibeBalance.mockResolvedValue(vibeBalance);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await cleanupQueryClient(queryClient);
  });

  it("shows the period's totals, the current streak and the points", async () => {
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 1, name: "insightsSurface.title" }),
    ).toBeInTheDocument();
    expect(mocked.summary).toHaveBeenCalledWith({ period: 30 });
    expect(await screen.findByText("insightsSurface.values.kg(5,400)")).toBeInTheDocument();
    expect(screen.getByText("insightsSurface.values.hoursMinutes(3|5)")).toBeInTheDocument();
    expect(screen.getByText("insightsSurface.values.days(3)")).toBeInTheDocument();
    // Each period total says which days it covers (Figma metric card: label, value, line).
    expect(screen.getAllByText("insightsSurface.supporting.lastDays(30)")).toHaveLength(5);
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(await screen.findByText("240")).toBeInTheDocument();
  });

  it("shows loads in pounds for an imperial athlete", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    renderPage();

    // 5,400 kg is 11,905 lb.
    expect(await screen.findByText("insightsSurface.values.lb(11,905)")).toBeInTheDocument();
  });

  it("reloads every figure for another period", async () => {
    renderPage();
    await screen.findByText("insightsSurface.values.kg(5,400)");

    const periods = screen.getByRole("group", { name: "insightsSurface.filters.period" });
    fireEvent.click(within(periods).getByRole("button", { name: "insightsSurface.periods.90" }));

    await waitFor(() => expect(mocked.summary).toHaveBeenCalledWith({ period: 90 }));
    expect(mocked.trends).toHaveBeenCalledWith({ period: 90 }, "day");
    expect(
      within(periods).getByRole("button", { name: "insightsSurface.periods.90" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("draws the trend with a table of the same numbers, by day or by week", async () => {
    renderPage();

    const table = await screen.findByRole("table", {
      name: "insightsSurface.chart.sessionsDay",
    });
    // Every day of the period is a row, with zero where nothing was done.
    expect(within(table).getAllByRole("row").length).toBeGreaterThan(30);
    expect(within(table).getByRole("cell", { name: "2" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "insightsSurface.chart.showTable" }));
    expect(screen.getByRole("button", { name: "insightsSurface.chart.hideTable" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const measures = screen.getByRole("group", { name: "insightsSurface.filters.measure" });
    fireEvent.click(
      within(measures).getByRole("button", { name: "insightsSurface.measures.volume" }),
    );
    const volumeTable = await screen.findByRole("table", {
      name: "insightsSurface.chart.volumeDay",
    });
    expect(
      within(volumeTable).getByRole("cell", { name: "insightsSurface.values.kg(900)" }),
    ).toBeInTheDocument();

    const groupings = screen.getByRole("group", { name: "insightsSurface.filters.grouping" });
    fireEvent.click(
      within(groupings).getByRole("button", { name: "insightsSurface.groupings.week" }),
    );
    await waitFor(() => expect(mocked.trends).toHaveBeenCalledWith({ period: 30 }, "week"));
  });

  it("shows a custom range of dates and checks it before asking the server", async () => {
    renderPage();
    await screen.findByText("insightsSurface.values.kg(5,400)");

    const periods = screen.getByRole("group", { name: "insightsSurface.filters.period" });
    fireEvent.click(
      within(periods).getByRole("button", { name: "insightsSurface.periods.custom" }),
    );
    const from = screen.getByLabelText("insightsSurface.range.from");
    const to = screen.getByLabelText("insightsSurface.range.to");

    fireEvent.change(from, { target: { value: "2026-11-01" } });
    fireEvent.change(to, { target: { value: "2026-11-30" } });
    await waitFor(() =>
      expect(mocked.summary).toHaveBeenCalledWith({ from: "2026-11-01", to: "2026-11-30" }),
    );
    expect(mocked.trends).toHaveBeenCalledWith({ from: "2026-11-01", to: "2026-11-30" }, "day");

    // A reversed range is explained and never sent.
    mocked.summary.mockClear();
    fireEvent.change(from, { target: { value: "2026-12-15" } });
    expect(await screen.findByText(/insightsSurface\.range\.order/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "insightsSurface.actions.export" })).toBeDisabled();
    expect(mocked.summary).not.toHaveBeenCalled();

    // So is one longer than the server allows.
    fireEvent.change(from, { target: { value: "2025-01-01" } });
    expect(await screen.findByText("insightsSurface.range.tooLong(366)")).toBeInTheDocument();
    expect(mocked.summary).not.toHaveBeenCalled();
  });

  it("groups the trend by month", async () => {
    mocked.trends.mockResolvedValue({
      ...trends,
      group_by: "month",
      data: [{ date: thisMonthUtc, sessions: 6, volume: 3000 }],
    });
    renderPage();
    await screen.findByRole("table", { name: "insightsSurface.chart.sessionsDay" });

    const groupings = screen.getByRole("group", { name: "insightsSurface.filters.grouping" });
    fireEvent.click(
      within(groupings).getByRole("button", { name: "insightsSurface.groupings.month" }),
    );

    await waitFor(() => expect(mocked.trends).toHaveBeenCalledWith({ period: 30 }, "month"));
    const table = await screen.findByRole("table", { name: "insightsSurface.chart.sessionsMonth" });
    expect(
      within(table).getByRole("columnheader", { name: "insightsSurface.chart.month" }),
    ).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "6" })).toBeInTheDocument();
  });

  it("includes private workouts in the CSV only after a warning", async () => {
    mocked.exportProgress.mockResolvedValue(new Blob(["x"], { type: "text/csv" }));
    renderPage();
    await screen.findByText("insightsSurface.values.kg(5,400)");

    expect(screen.queryByText("insightsSurface.export.privateWarning")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("insightsSurface.export.includePrivate"));
    expect(screen.getByText("insightsSurface.export.privateWarning")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "insightsSurface.actions.export" }));
    await waitFor(() =>
      expect(mocked.exportProgress).toHaveBeenCalledWith({ period: 30 }, "day", true),
    );
  });

  it("lists personal records with the load, repetitions and date", async () => {
    renderPage();

    expect(await screen.findByText("Back Squat")).toBeInTheDocument();
    expect(screen.getByText("insightsSurface.records.count(2)")).toBeInTheDocument();
    expect(
      screen.getByText(
        /insightsSurface\.records\.heaviest\(insightsSurface\.values\.kg\(100\)\|5\|/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("insightsSurface.records.unnamed")).toBeInTheDocument();
    expect(screen.getByText(/insightsSurface\.records\.mostReps\(15\|/)).toBeInTheDocument();
  });

  it("explains empty states instead of drawing nothing", async () => {
    mocked.trends.mockResolvedValue({ ...trends, data: [] });
    mocked.records.mockResolvedValue({ data: [] });
    renderPage();

    expect(await screen.findByText("insightsSurface.empty")).toBeInTheDocument();
    expect(await screen.findByText("insightsSurface.records.empty")).toBeInTheDocument();
  });

  it("offers a retry when a figure can't be loaded", async () => {
    mocked.summary.mockRejectedValueOnce(new Error("down")).mockResolvedValue(summary);
    renderPage();

    expect(await screen.findByText("insightsSurface.errors.summary")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
    expect(await screen.findByText("insightsSurface.values.kg(5,400)")).toBeInTheDocument();
  });

  it("downloads the period's report as CSV, and says so when it fails", async () => {
    const blob = new Blob(["section,metric,value"], { type: "text/csv" });
    mocked.exportProgress.mockResolvedValueOnce(blob).mockRejectedValueOnce(new Error("down"));
    renderPage();
    await screen.findByText("insightsSurface.values.kg(5,400)");

    fireEvent.click(screen.getByRole("button", { name: "insightsSurface.actions.export" }));
    await waitFor(() =>
      expect(downloadBlob).toHaveBeenCalledWith(blob, "progress-report-30d-day.csv"),
    );
    // Private workouts stay out of the file unless the athlete asks (FR-007).
    expect(mocked.exportProgress).toHaveBeenCalledWith({ period: 30 }, "day", false);

    fireEvent.click(screen.getByRole("button", { name: "insightsSurface.actions.export" }));
    expect(await screen.findByText("insightsSurface.errors.export")).toBeInTheDocument();
  });

  describe("Vibe balance (FR-015)", () => {
    it("shows each Vibe's share, level change and form as text, in Vibe order", async () => {
      renderPage();

      const heading = await screen.findByRole("heading", {
        name: "insightsSurface.sections.vibeBalance",
      });
      expect(heading).toBeInTheDocument();
      expect(mocked.vibeBalance).toHaveBeenCalledWith({ period: 30 });
      await screen.findByText("vibeBalance.share(75%)");
      const cards = document.querySelectorAll('[data-component="vibe-balance-list"] > li');
      expect(Array.from(cards).map((card) => card.getAttribute("data-vibe"))).toEqual([...VIBES]);
      const strength = within(cards[0] as HTMLElement);
      expect(strength.getByText("vibes.strength.name")).toBeInTheDocument();
      expect(strength.getByText("vibeBalance.share(75%)")).toBeInTheDocument();
      expect(
        strength.getByText(
          "vibeBalance.sessions(3) · vibeBalance.level(1,240|+40) · vibeBalance.form(90%)",
        ),
      ).toBeInTheDocument();
      // A Vibe never trained has no form: it says so instead of showing zero.
      expect(
        within(cards[1] as HTMLElement).getByText(/vibeBalance\.formNone/),
      ).toBeInTheDocument();
      expect(screen.getByText("vibeBalance.formNote")).toBeInTheDocument();
      expect(screen.queryByText("vibeBalance.empty")).not.toBeInTheDocument();
    });

    it("explains a period without training and still shows levels and form", async () => {
      mocked.vibeBalance.mockResolvedValue({
        ...vibeBalance,
        sessions: 0,
        vibes: vibeBalance.vibes.map((vibe) => ({ ...vibe, share: null, sessions: 0 })),
      });
      renderPage();

      expect(await screen.findByText("vibeBalance.empty")).toBeInTheDocument();
      expect(screen.getAllByText("vibeBalance.share(0%)")).toHaveLength(VIBES.length);
    });

    it("follows the chosen period", async () => {
      renderPage();
      await screen.findByText("vibeBalance.share(75%)");

      const periods = screen.getByRole("group", { name: "insightsSurface.filters.period" });
      fireEvent.click(within(periods).getByRole("button", { name: "insightsSurface.periods.7" }));

      await waitFor(() => expect(mocked.vibeBalance).toHaveBeenCalledWith({ period: 7 }));
    });

    it("shows loading, then offers a retry when it can't be loaded", async () => {
      mocked.vibeBalance.mockRejectedValueOnce(new Error("down")).mockResolvedValue(vibeBalance);
      renderPage();

      expect(await screen.findByText("insightsSurface.errors.vibeBalance")).toBeInTheDocument();
      // Only this panel failed, so its retry is the only one on the page.
      fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
      expect(await screen.findByText("vibeBalance.share(75%)")).toBeInTheDocument();
    });
  });
});
