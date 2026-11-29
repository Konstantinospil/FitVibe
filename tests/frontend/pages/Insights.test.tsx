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
  exportProgress: vi.mocked(api.exportProgress),
};

const summary: api.ProgressSummary = {
  period: 30,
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

const trends: api.ProgressTrends = {
  period: 30,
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
    });
    mocked.summary.mockResolvedValue(summary);
    mocked.trends.mockResolvedValue(trends);
    mocked.records.mockResolvedValue(records);
    mocked.points.mockResolvedValue({ balance: 240, recent: [] });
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
    expect(mocked.summary).toHaveBeenCalledWith(30);
    expect(await screen.findByText("insightsSurface.values.kg(5,400)")).toBeInTheDocument();
    expect(screen.getByText("insightsSurface.values.hoursMinutes(3|5)")).toBeInTheDocument();
    expect(screen.getByText("insightsSurface.values.days(3)")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(await screen.findByText("240")).toBeInTheDocument();
  });

  it("shows loads in pounds for an imperial athlete", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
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

    await waitFor(() => expect(mocked.summary).toHaveBeenCalledWith(90));
    expect(mocked.trends).toHaveBeenCalledWith(90, "day");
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
    await waitFor(() => expect(mocked.trends).toHaveBeenCalledWith(30, "week"));
  });

  it("lists personal records with the load, repetitions and date", async () => {
    renderPage();

    expect(await screen.findByText("Back Squat")).toBeInTheDocument();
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
    expect(mocked.exportProgress).toHaveBeenCalledWith(30, "day");

    fireEvent.click(screen.getByRole("button", { name: "insightsSurface.actions.export" }));
    expect(await screen.findByText("insightsSurface.errors.export")).toBeInTheDocument();
  });
});
