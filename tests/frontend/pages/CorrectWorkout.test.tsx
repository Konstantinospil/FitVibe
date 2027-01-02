import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CorrectWorkout from "../../src/pages/CorrectWorkout";
import * as api from "../../src/services/api";
import * as accountApi from "../../src/services/accountApi";
import * as sessionApi from "../../src/services/sessionApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options && Object.keys(options).length
        ? `${key}(${Object.entries(options)
            .map(([name, value]) => `${name}=${String(value)}`)
            .join(",")})`
        : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../src/lib/auth/useCurrentUserId", () => ({ useCurrentUserId: () => "me" }));
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  listExercises: vi.fn(),
}));
vi.mock("../../src/services/accountApi", async () => ({
  ...(await vi.importActual("../../src/services/accountApi")),
  getUserPreferences: vi.fn(),
}));
vi.mock("../../src/services/sessionApi", async () => ({
  ...(await vi.importActual("../../src/services/sessionApi")),
  getSession: vi.fn(),
  correctSession: vi.fn(),
}));

const correctSession = vi.mocked(sessionApi.correctSession);
const target = { reps: 5, weight_kg: 100 };
const workout: sessionApi.SessionWithExercises = {
  id: "s1",
  owner_id: "me",
  title: "Leg day",
  planned_at: "2026-11-20T09:00:00.000Z",
  planned_duration_min: 45,
  started_at: "2026-11-20T09:00:00.000Z",
  completed_at: "2026-11-20T09:45:00.000Z",
  status: "completed",
  visibility: "public",
  exercises: [
    {
      id: "row1",
      session_id: "s1",
      exercise_id: "squat",
      exercise_name: "Back squat",
      order_index: 1,
      status: "planned",
      source: "prescribed",
      sets: [
        {
          id: "a",
          order_index: 1,
          status: "completed",
          source: "prescribed",
          planned: target,
          ...target,
        },
        { id: "b", order_index: 2, status: "completed", source: "added", planned: null, reps: 8 },
      ],
    },
  ],
};

describe("CorrectWorkout", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    vi.mocked(api.listExercises).mockResolvedValue({ data: [], total: 0, limit: 100, offset: 0 });
    vi.mocked(sessionApi.getSession).mockResolvedValue(workout);
    correctSession.mockResolvedValue(workout);
    queryClient = createTestQueryClient();
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const open = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/sessions/s1/correct"]}>
          <Routes>
            <Route path="/sessions/:id/correct" element={<CorrectWorkout />} />
            <Route path="/sessions/:id" element={<p>Workout page</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  const setRow = (number: number) =>
    screen.findByRole("group", { name: `sessionDetail.set(number=${number})` });
  const save = () => fireEvent.click(screen.getByRole("button", { name: "correctWorkout.save" }));

  it("saves the changed sets in one request and returns to the workout", async () => {
    open();
    const planned = within(await setRow(1));
    fireEvent.click(planned.getByRole("checkbox", { name: "correctWorkout.done" }));
    expect(planned.getByLabelText("workoutEditor.fields.repetitions")).toBeDisabled();
    fireEvent.change(within(await setRow(2)).getByLabelText("workoutEditor.fields.repetitions"), {
      target: { value: "7" },
    });
    save();
    await screen.findByText("Workout page");
    expect(correctSession).toHaveBeenCalledWith(
      "s1",
      {
        sets: [
          { id: "a", status: "skipped" },
          expect.objectContaining({ id: "b", status: "completed", reps: 7 }),
        ],
      },
      expect.any(String),
    );
  });

  it("only offers removing what wasn't planned, and adds sets", async () => {
    open();
    await setRow(1);
    expect(screen.queryByRole("button", { name: /removeExercise/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /removeSet\(number=1/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /removeSet\(number=2/ }));
    fireEvent.click(screen.getByRole("button", { name: "logSurface.actions.addSet" }));
    save();
    await waitFor(() => expect(correctSession).toHaveBeenCalled());
    expect(correctSession.mock.calls[0][1]).toEqual({
      removed_set_ids: ["b"],
      added_sets: [expect.objectContaining({ exercise_row_id: "row1", reps: 5, weight_kg: 100 })],
    });
  });

  it("corrects the day, and refuses one in the future", async () => {
    open();
    const day = await screen.findByLabelText("calendarSurface.schedule.fields.day");
    fireEvent.change(day, { target: { value: "2999-01-01" } });
    save();
    expect(await screen.findByText("logSurface.errors.future")).toBeInTheDocument();
    expect(correctSession).not.toHaveBeenCalled();

    fireEvent.change(day, { target: { value: "2026-11-19" } });
    save();
    await waitFor(() => expect(correctSession).toHaveBeenCalled());
    expect(correctSession.mock.calls[0][1]).toEqual({
      performed: { started_at: "2026-11-19T09:00:00.000Z", duration_min: 45 },
    });
  });

  it("names an invalid value, and sends nothing when nothing changed", async () => {
    open();
    const reps = within(await setRow(1)).getByLabelText("workoutEditor.fields.repetitions");
    fireEvent.change(reps, { target: { value: "2.5" } });
    save();
    expect(await screen.findByText(/logSurface.errors.invalidSet/)).toBeInTheDocument();
    fireEvent.change(reps, { target: { value: "5" } });
    save();
    await screen.findByText("Workout page");
    expect(correctSession).not.toHaveBeenCalled();
  });

  it("keeps the entries after a failed save and uses the same key again", async () => {
    correctSession.mockRejectedValueOnce(new Error("offline"));
    open();
    fireEvent.click(within(await setRow(1)).getByRole("checkbox"));
    save();
    expect(await screen.findByText("correctWorkout.error")).toBeInTheDocument();
    save();
    await screen.findByText("Workout page");
    expect(correctSession.mock.calls[1]).toEqual(correctSession.mock.calls[0]);
  });

  it.each([
    ["someone else's workout", { owner_id: "other" }],
    ["a workout in progress", { status: "in_progress" as const }],
  ])("goes back to the workout for %s", async (_case, over) => {
    vi.mocked(sessionApi.getSession).mockResolvedValue({ ...workout, ...over });
    open();
    expect(await screen.findByText("Workout page")).toBeInTheDocument();
  });
});
