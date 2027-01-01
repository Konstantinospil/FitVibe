import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryWorkouts } from "../../src/components/composites/LibraryWorkouts";
import * as workoutApi from "../../src/services/workoutApi";
import * as sessionApi from "../../src/services/sessionApi";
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

vi.mock("../../src/store/auth.store", () => ({
  useAuthStore: (
    selector: (state: { user: { id: string }; isAuthenticated: boolean }) => unknown,
  ) => selector({ user: { id: "user-1" }, isAuthenticated: true }),
}));
vi.mock("../../src/services/accountApi", () => ({
  getCurrentUser: vi.fn(),
  getUserPreferences: vi.fn(),
}));
vi.mock("../../src/services/workoutApi", () => ({
  listWorkouts: vi.fn(),
  getWorkout: vi.fn(),
  planWorkout: vi.fn(),
  updateWorkout: vi.fn(),
  removeWorkout: vi.fn(),
}));
vi.mock("../../src/services/sessionApi", async () => {
  const actual = await vi.importActual("../../src/services/sessionApi");
  return { ...actual, updateSession: vi.fn() };
});

const mocked = vi.mocked(workoutApi);

const card = (overrides: Partial<workoutApi.WorkoutCard> = {}): workoutApi.WorkoutCard => ({
  id: "workout-1",
  name: "Leg day",
  visibility: "private",
  owner: { id: "user-1", username: "me", displayName: "Me" },
  description: null,
  isOwner: true,
  plannedDurationMin: 60,
  exerciseCount: 2,
  typeCodes: ["strength", "explosivity"],
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  ...overrides,
});

const someoneElses = () =>
  card({
    id: "workout-2",
    name: "Sam's sprints",
    visibility: "public",
    owner: { id: "user-2", username: "sam", displayName: "Sam" },
    isOwner: false,
    typeCodes: [],
  });

const list = (data: workoutApi.WorkoutCard[], total = data.length) => ({
  data,
  total,
  limit: 20,
  offset: 0,
});

/** What axios rejects with when the server refuses an overlapping time. */
const scheduleConflict = () => ({
  isAxiosError: true,
  response: {
    status: 422,
    data: {
      error: {
        code: "E.SESSION.SCHEDULE_CONFLICT",
        details: { conflictingSessionIds: ["other"] },
      },
    },
  },
});

describe("LibraryWorkouts (ADR-052, US-4.6)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    mocked.listWorkouts.mockImplementation(async ({ scope }) =>
      scope === "mine" ? list([card()]) : list([card({ visibility: "public" }), someoneElses()]),
    );
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  it("shows the global workouts with what they are about, without an owner (US-4.6-AC05)", async () => {
    const murph = card({
      id: "murph",
      name: "Murph",
      visibility: "public",
      owner: null,
      isOwner: false,
      description: "Two runs and 600 repetitions.",
    });
    mocked.listWorkouts.mockResolvedValue(list([murph]));
    mocked.getWorkout.mockResolvedValue({ ...murph, exercises: [], blocks: [] });
    renderTab();
    fireEvent.click(
      await screen.findByRole("button", { name: /librarySurface.workouts.scope.global/ }),
    );
    await waitFor(() =>
      expect(mocked.listWorkouts).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: "global" }),
      ),
    );
    expect(await screen.findByText("librarySurface.source.global")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "librarySurface.workouts.actions.rename" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.details" }));
    expect(await screen.findByText("Two runs and 600 repetitions.")).toBeInTheDocument();
  });

  const renderTab = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/library?tab=workouts"]}>
          <Routes>
            <Route path="/library" element={<LibraryWorkouts />} />
            <Route path="/sessions/:id" element={<p>session page</p>} />
            <Route path="/start/:id" element={<p>live workout</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  const cardFor = async (name: string) =>
    (await screen.findByText(name)).closest(".training-summary-card") as HTMLElement;

  it("lists the athlete's own workouts with length, exercises and the Vibes they train", async () => {
    renderTab();
    const own = await cardFor("Leg day");

    expect(mocked.listWorkouts).toHaveBeenCalledWith({ scope: "mine", limit: 20, offset: 0 });
    expect(within(own).getByText("librarySurface.workouts.visibility.private")).toBeInTheDocument();
    expect(within(own).getByText("librarySurface.workouts.summary(60|2)")).toBeInTheDocument();
    // Unknown type codes are left out; known ones show as Vibes in canonical order.
    const vibes = within(own).getByRole("list", { name: "librarySurface.workouts.vibesLabel" });
    expect(
      within(vibes)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["vibes.strength.name", "vibes.explosivity.name"]);
  });

  it("shows public workouts with their author and owner actions only on the athlete's own", async () => {
    renderTab();
    await screen.findByText("Leg day");
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.workouts.scope.public" }));

    const other = await cardFor("Sam's sprints");
    expect(mocked.listWorkouts).toHaveBeenLastCalledWith({ scope: "public", limit: 20, offset: 0 });
    expect(within(other).getByText("librarySurface.workouts.by(Sam)")).toBeInTheDocument();
    expect(
      within(other).queryByRole("button", { name: "librarySurface.workouts.actions.rename" }),
    ).not.toBeInTheDocument();
    expect(
      within(other).getByRole("button", { name: "librarySurface.workouts.actions.plan" }),
    ).toBeInTheDocument();
  });

  it("says when there are no workouts yet, per scope", async () => {
    mocked.listWorkouts.mockResolvedValue(list([]));
    renderTab();

    expect(
      await screen.findByText("librarySurface.workouts.states.empty.mine"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.workouts.scope.public" }));
    expect(
      await screen.findByText("librarySurface.workouts.states.empty.public"),
    ).toBeInTheDocument();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    mocked.listWorkouts.mockRejectedValueOnce(new Error("offline"));
    renderTab();

    expect(await screen.findByText("librarySurface.workouts.states.error")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
    expect(await screen.findByText("Leg day")).toBeInTheDocument();
  });

  it("shows a workout's planned structure, blocks included", async () => {
    mocked.getWorkout.mockResolvedValue({
      ...card(),
      exercises: [
        {
          order: 1,
          exerciseId: "squat",
          name: "Back squat",
          typeCode: "strength",
          blockId: null,
          sets: [
            { order: 1, planned: { reps: 5, weight_kg: 100 } },
            { order: 2, planned: null },
          ],
        },
        {
          order: 2,
          exerciseId: "jump",
          name: "Box jump",
          typeCode: "plyometrics",
          blockId: "block-1",
          sets: [{ order: 1, planned: { reps: 3 } }],
        },
      ],
      blocks: [
        {
          id: "block-1",
          kind: "circuit",
          name: "Finisher",
          rounds: 3,
          work_sec: null,
          rest_sec: null,
          round_rest_sec: 60,
        },
      ],
    });
    renderTab();
    const own = await cardFor("Leg day");
    fireEvent.click(within(own).getByRole("button", { name: "librarySurface.actions.details" }));

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Back squat")).toBeInTheDocument();
    expect(mocked.getWorkout).toHaveBeenCalledWith("workout-1");
    expect(within(dialog).getByText("Finisher")).toBeInTheDocument();
    expect(within(dialog).getByText("librarySurface.workouts.details.sets(2)")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /librarySurface\.workouts\.details\.set\(2\|librarySurface\.workouts\.details\.noTarget\)/,
      ),
    ).toBeInTheDocument();
  });

  it("plans a workout at the chosen time and opens the new session", async () => {
    mocked.planWorkout.mockResolvedValue({ id: "planned-1" } as sessionApi.SessionWithExercises);
    renderTab();
    const own = await cardFor("Leg day");
    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.plan" }),
    );

    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", {
      name: "librarySurface.workouts.plan.confirm",
    });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("librarySurface.workouts.plan.start"), {
      target: { value: "2026-12-10T07:30" },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(mocked.planWorkout).toHaveBeenCalledWith(
        "workout-1",
        new Date("2026-12-10T07:30").toISOString(),
      ),
    );
    expect(await screen.findByText("session page")).toBeInTheDocument();
  });

  it("explains a time clash when planning", async () => {
    mocked.planWorkout.mockRejectedValue(scheduleConflict());
    renderTab();
    const own = await cardFor("Leg day");
    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.plan" }),
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("librarySurface.workouts.plan.start"), {
      target: { value: "2026-12-10T07:30" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "librarySurface.workouts.plan.confirm" }),
    );

    expect(
      await within(dialog).findByText("librarySurface.workouts.plan.conflict"),
    ).toBeInTheDocument();
  });

  it("starts a workout now and opens the live workout", async () => {
    mocked.planWorkout.mockResolvedValue({ id: "planned-1" } as sessionApi.SessionWithExercises);
    vi.mocked(sessionApi.updateSession).mockResolvedValue({
      id: "planned-1",
      status: "in_progress",
    } as sessionApi.SessionWithExercises);
    renderTab();
    const own = await cardFor("Leg day");
    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.start" }),
    );

    await waitFor(() =>
      expect(sessionApi.updateSession).toHaveBeenCalledWith("planned-1", { status: "in_progress" }),
    );
    expect(mocked.planWorkout).toHaveBeenCalledWith("workout-1", expect.any(String));
    expect(await screen.findByText("live workout")).toBeInTheDocument();
  });

  it("explains a time clash when starting now", async () => {
    mocked.planWorkout.mockRejectedValue(scheduleConflict());
    renderTab();
    const own = await cardFor("Leg day");
    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.start" }),
    );

    expect(await screen.findByText("librarySurface.workouts.plan.conflict")).toBeInTheDocument();
    expect(sessionApi.updateSession).not.toHaveBeenCalled();
  });

  it("lets the owner rename and share a workout", async () => {
    mocked.updateWorkout.mockResolvedValue(card({ name: "Heavy legs" }));
    renderTab();
    const own = await cardFor("Leg day");

    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.makePublic" }),
    );
    await waitFor(() =>
      expect(mocked.updateWorkout).toHaveBeenCalledWith("workout-1", { visibility: "public" }),
    );

    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.rename" }),
    );
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByLabelText("librarySurface.workouts.rename.name");
    expect(name).toHaveValue("Leg day");
    fireEvent.change(name, { target: { value: "x" } });
    const save = within(dialog).getByRole("button", { name: "librarySurface.actions.save" });
    expect(save).toBeDisabled();
    fireEvent.change(name, { target: { value: "  Heavy legs " } });
    fireEvent.click(save);

    await waitFor(() =>
      expect(mocked.updateWorkout).toHaveBeenLastCalledWith("workout-1", { name: "Heavy legs" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("removes a workout only after confirmation", async () => {
    mocked.removeWorkout.mockResolvedValue(undefined);
    renderTab();
    const own = await cardFor("Leg day");
    fireEvent.click(
      within(own).getByRole("button", { name: "librarySurface.workouts.actions.remove" }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(mocked.removeWorkout).not.toHaveBeenCalled();
    expect(
      within(dialog).getByText("librarySurface.workouts.remove.description(Leg day)"),
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "librarySurface.workouts.remove.confirm" }),
    );

    await waitFor(() => expect(mocked.removeWorkout).toHaveBeenCalledWith("workout-1"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("pages through a long list", async () => {
    mocked.listWorkouts.mockImplementation(async ({ offset }) => ({
      ...list([card({ id: `w-${offset}`, name: `Workout ${offset}` })], 25),
      offset,
    }));
    renderTab();
    await screen.findByText("Workout 0");

    fireEvent.click(screen.getByRole("button", { name: "actions.next" }));
    expect(await screen.findByText("Workout 20")).toBeInTheDocument();
    expect(mocked.listWorkouts).toHaveBeenLastCalledWith({ scope: "mine", limit: 20, offset: 20 });
  });
});
