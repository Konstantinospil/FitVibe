import React from "react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StartWorkout from "../../src/pages/StartWorkout";
import * as sessionApi from "../../src/services/sessionApi";
import type { SessionListItem, SessionWithExercises } from "../../src/services/sessionApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

vi.mock("../../src/services/sessionApi", async () => {
  const actual = await vi.importActual("../../src/services/sessionApi");
  return { ...actual, listSessions: vi.fn(), createSession: vi.fn(), updateSession: vi.fn() };
});

const mocked = vi.mocked(sessionApi);

const running = (id: string, title: string | null): SessionListItem => ({
  id,
  owner_id: "user-1",
  title,
  planned_at: "2026-12-26T09:00:00.000Z",
  planned_duration_min: 60,
  status: "in_progress",
  visibility: "private",
  started_at: "2026-12-26T09:05:00.000Z",
  exercise_count: 0,
});
const listOf = (...data: SessionListItem[]) => ({ data, total: data.length, limit: 10, offset: 0 });
const stored = (status: SessionWithExercises["status"]): SessionWithExercises => ({
  ...running("new", null),
  status,
  exercises: [],
});

const LivePage = () => <p>live {useParams<{ id: string }>().id}</p>;

/** `/start` without a workout (ADR-069, #290). */
describe("StartWorkout", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const renderStart = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/start"]}>
          <Routes>
            <Route path="/start" element={<StartWorkout />} />
            <Route path="/start/:id" element={<LivePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  const startButton = () => screen.findByRole("button", { name: "liveWorkout.start.action" });

  it("continues the one workout in progress and creates none", async () => {
    mocked.listSessions.mockResolvedValue(listOf(running("run", "Run")));
    renderStart();

    expect(await screen.findByText("live run")).toBeInTheDocument();
    expect(mocked.listSessions).toHaveBeenCalledWith({ status: "in_progress" });
    expect(mocked.createSession).not.toHaveBeenCalled();
  });

  it("lets the athlete choose between several", async () => {
    mocked.listSessions.mockResolvedValue(listOf(running("run", "Run"), running("lift", null)));
    renderStart();

    expect(await screen.findByText("Run")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "liveWorkout.start.action" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "sessionDetail.continue" })[1]);
    expect(await screen.findByText("live lift")).toBeInTheDocument();
  });

  it("starts an empty private workout only when asked to", async () => {
    mocked.listSessions.mockResolvedValue(listOf());
    mocked.createSession.mockResolvedValue(stored("planned"));
    mocked.updateSession.mockResolvedValue(stored("in_progress"));
    renderStart();

    const button = await startButton();
    expect(mocked.createSession).not.toHaveBeenCalled();
    fireEvent.click(button);

    expect(await screen.findByText("live new")).toBeInTheDocument();
    expect(mocked.createSession).toHaveBeenCalledWith({
      planned_at: expect.any(String),
      visibility: "private",
    });
    expect(mocked.updateSession).toHaveBeenCalledWith("new", { status: "in_progress" });
  });

  it("opens the stored workout when only starting it failed, so none is left behind", async () => {
    mocked.listSessions.mockResolvedValue(listOf());
    mocked.createSession.mockResolvedValue(stored("planned"));
    mocked.updateSession.mockRejectedValue(new Error("offline"));
    renderStart();

    fireEvent.click(await startButton());
    expect(await screen.findByText("live new")).toBeInTheDocument();
  });

  it("says when the workout couldn't be created", async () => {
    mocked.listSessions.mockResolvedValue(listOf());
    mocked.createSession.mockRejectedValue(new Error("offline"));
    renderStart();

    fireEvent.click(await startButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("liveWorkout.errors.start");
    expect(await startButton()).toBeEnabled();
  });

  it("offers a retry when the workouts in progress can't be loaded", async () => {
    mocked.listSessions.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(listOf());
    renderStart();

    expect(await screen.findByText("liveWorkout.errors.load")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
    await waitFor(async () => expect(await startButton()).toBeInTheDocument());
  });
});
