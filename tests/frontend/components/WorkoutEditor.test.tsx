import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkoutEditor from "../../src/components/composites/WorkoutEditor";
import * as api from "../../src/services/api";
import * as accountApi from "../../src/services/accountApi";
import * as planApi from "../../src/services/planApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return {
    ...actual,
    listExercises: vi.fn(),
    createSession: vi.fn(),
    updateSession: vi.fn(),
  };
});

vi.mock("../../src/services/accountApi", async () => {
  const actual = await vi.importActual("../../src/services/accountApi");
  return { ...actual, getUserPreferences: vi.fn() };
});

vi.mock("../../src/services/planApi", () => ({
  listTrainingPlans: vi.fn(),
}));

const { apiErrorSpy } = vi.hoisted(() => ({
  apiErrorSpy: vi.fn(),
}));

vi.mock("../../src/utils/logger", () => ({
  logger: { apiError: apiErrorSpy },
}));

const mockedApi = {
  listExercises: vi.mocked(api.listExercises),
  createSession: vi.mocked(api.createSession),
  updateSession: vi.mocked(api.updateSession),
};

const exerciseResponse: api.ExercisesListResponse = {
  data: [
    {
      id: "exercise-1",
      name: "Push up",
      owner_id: null,
      measure: "repetition",
      main_vibe: "strength",
      second_vibe: null,
      main_body_part: null,
      auxiliary_body_part: null,
      equipment: [],
      distance_profile: null,
      is_public: true,
      description_en: null,
      description_de: null,
    },
  ],
  total: 1,
  limit: 100,
  offset: 0,
};

const savedSession: api.SessionWithExercises = {
  id: "session-created",
  owner_id: "user-1",
  title: "Upper body",
  planned_at: "2026-01-15T12:00:00.000Z",
  planned_duration_min: 60,
  status: "planned",
  visibility: "private",
  exercises: [],
};

/** The picker's labelled button, and the plus that replaces it on phones by CSS (#289). */
const addButtons = () => {
  const buttons = screen.getAllByRole("button", { name: "workoutEditor.actions.addExercise" });
  expect(buttons).toHaveLength(2);
  const labelled = buttons.find((button) => button.textContent !== "")!;
  const plus = buttons.find((button) => button.textContent === "")!;
  expect(plus).toHaveClass("workout-editor__add");
  return { labelled, plus };
};

describe("WorkoutEditor", () => {
  let queryClient: QueryClient;
  const onClose = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    queryClient = createTestQueryClient();
    mockedApi.listExercises.mockResolvedValue(exerciseResponse);
    vi.mocked(planApi.listTrainingPlans).mockResolvedValue([]);
    mockedApi.createSession.mockResolvedValue(savedSession);
    mockedApi.updateSession.mockResolvedValue({
      ...savedSession,
      status: "in_progress",
    });
    onClose.mockClear();
    apiErrorSpy.mockClear();
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const renderEditor = (session?: api.SessionWithExercises) =>
    render(
      <QueryClientProvider client={queryClient}>
        <WorkoutEditor open onClose={onClose} session={session} />
      </QueryClientProvider>,
    );

  const addExercise = async () => {
    const select = await screen.findByLabelText("workoutEditor.fields.exercise");
    await screen.findByRole("option", { name: "Push up" });

    fireEvent.change(select, { target: { value: "exercise-1" } });

    const { labelled: addButton } = addButtons();
    await waitFor(() => {
      expect(addButton).toBeEnabled();
    });

    fireEvent.click(addButton);

    await screen.findByLabelText("workoutEditor.fields.exertion");
  };

  it("creates a planned session using canonical session fields", async () => {
    renderEditor();
    await addExercise();

    fireEvent.change(screen.getByLabelText("workoutEditor.fields.name"), {
      target: { value: "Upper body" },
    });
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.repetitions"), {
      target: { value: "12" },
    });
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.weight"), {
      target: { value: "40" },
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "workoutEditor.actions.plan",
      }),
    );

    await waitFor(() => {
      expect(mockedApi.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Upper body",
          visibility: "private",
          exercises: [
            expect.objectContaining({
              exercise_id: "exercise-1",
              order: 1,
              planned: expect.objectContaining({
                sets: 1,
                reps: 12,
                load: 40,
              }),
            }),
          ],
        }),
      );
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("saves selected unactivated plan ID with the planned workout", async () => {
    vi.mocked(planApi.listTrainingPlans).mockResolvedValue([
      {
        id: "plan-1",
        user_id: "user-1",
        name: "Weekly strength",
        status: "active",
        start_date: "2026-01-12",
        end_date: null,
        session_count: 0,
        completed_count: 0,
        progress_percent: 0,
        revision: 1,
        archived_at: null,
        activated_at: null,
      },
    ]);
    renderEditor();
    await addExercise();
    const selector = await screen.findByLabelText("workoutEditor.fields.trainingPlan");
    await screen.findByRole("option", { name: "Weekly strength" });
    fireEvent.change(selector, { target: { value: "plan-1" } });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));
    await waitFor(() =>
      expect(mockedApi.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ plan_id: "plan-1" }),
      ),
    );
  });

  it("starts a newly created session by transitioning the saved session", async () => {
    renderEditor();
    await addExercise();

    fireEvent.click(
      screen.getByRole("button", {
        name: "workoutEditor.actions.start",
      }),
    );

    await waitFor(() => {
      expect(mockedApi.createSession).toHaveBeenCalled();
      expect(mockedApi.updateSession).toHaveBeenCalledWith(
        "session-created",
        expect.objectContaining({
          status: "in_progress",
          started_at: expect.any(String),
        }),
      );
    });
  });

  describe("interval and circuit blocks (ADR-046)", () => {
    const chooseBlock = (value: string) =>
      fireEvent.change(screen.getByLabelText("workoutEditor.fields.block"), {
        target: { value },
      });

    it("turns the exercise into an interval block whose rounds are its sets", async () => {
      renderEditor();
      await addExercise();
      chooseBlock("interval");

      fireEvent.change(screen.getByLabelText("workoutEditor.fields.rounds"), {
        target: { value: "8" },
      });
      fireEvent.change(screen.getByLabelText("workoutEditor.fields.work"), {
        target: { value: "20" },
      });
      fireEvent.change(screen.getByLabelText("workoutEditor.fields.blockRest"), {
        target: { value: "10" },
      });
      // The block replaces the exercise's own sets, duration and set rest.
      expect(screen.queryByLabelText("workoutEditor.fields.sets")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("workoutEditor.fields.duration")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("workoutEditor.fields.restSet")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

      await waitFor(() => expect(mockedApi.createSession).toHaveBeenCalled());
      const payload = mockedApi.createSession.mock.calls[0][0];
      expect(payload.blocks).toEqual([
        {
          ref: 1,
          kind: "interval",
          name: null,
          rounds: 8,
          work_sec: 20,
          rest_sec: 10,
          round_rest_sec: null,
        },
      ]);
      const [member] = payload.exercises ?? [];
      expect(member.block_ref).toBe(1);
      expect(member.planned?.sets).toBe(8);
      expect(member.sets).toHaveLength(8);
      expect(member.sets?.[0].planned).toMatchObject({ duration_sec: 20, rest_sec: 10 });
    });

    it("keeps a circuit of one exercise from being saved", async () => {
      renderEditor();
      await addExercise();
      chooseBlock("circuit");

      expect(screen.getByText("workoutEditor.errors.circuitSize")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "workoutEditor.actions.plan" })).toBeDisabled();

      await addExercise();
      chooseBlock("join");
      expect(screen.queryByText("workoutEditor.errors.circuitSize")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

      await waitFor(() => expect(mockedApi.createSession).toHaveBeenCalled());
      const payload = mockedApi.createSession.mock.calls[0][0];
      expect(payload.blocks).toEqual([expect.objectContaining({ ref: 1, kind: "circuit" })]);
      expect(payload.exercises?.map((exercise) => exercise.block_ref)).toEqual([1, 1]);
    });

    it("keeps an existing session's blocks when it is saved again", async () => {
      const existing: api.SessionWithExercises = {
        ...savedSession,
        id: "existing",
        blocks: [
          {
            id: "block-1",
            kind: "interval",
            name: "Tabata",
            rounds: 8,
            work_sec: 20,
            rest_sec: 10,
            round_rest_sec: null,
          },
        ],
        exercises: [
          {
            id: "session-ex-1",
            session_id: "existing",
            exercise_id: "exercise-1",
            order_index: 1,
            block_id: "block-1",
            status: "planned",
            source: "prescribed",
            planned: { sets: 8 },
            sets: [],
          },
        ],
      };
      renderEditor(existing);
      expect(await screen.findByDisplayValue("Tabata")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

      await waitFor(() => expect(mockedApi.updateSession).toHaveBeenCalled());
      const [, payload] = mockedApi.updateSession.mock.calls[0];
      expect(payload.blocks).toEqual([
        expect.objectContaining({
          ref: 1,
          kind: "interval",
          name: "Tabata",
          rounds: 8,
          work_sec: 20,
        }),
      ]);
      expect(payload.exercises?.[0].block_ref).toBe(1);
    });
  });

  it("edits an existing session instead of creating a duplicate", async () => {
    const existing: api.SessionWithExercises = {
      ...savedSession,
      id: "existing",
      title: "Existing workout",
      exercises: [
        {
          id: "session-ex-1",
          session_id: "existing",
          exercise_id: "exercise-1",
          order_index: 0,
          status: "planned",
          source: "prescribed",
          planned: { sets: 2, reps: 8 },
          sets: [],
        },
      ],
    };
    renderEditor(existing);

    expect(await screen.findByDisplayValue("Existing workout")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "workoutEditor.actions.plan",
      }),
    );

    await waitFor(() => {
      expect(mockedApi.updateSession).toHaveBeenCalledWith(
        "existing",
        expect.objectContaining({ status: "planned" }),
      );
    });
    expect(mockedApi.createSession).not.toHaveBeenCalled();
  });

  it("plans load in pounds for an imperial athlete and stores kilograms", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    const existing: api.SessionWithExercises = {
      ...savedSession,
      id: "existing",
      title: "Existing workout",
      exercises: [
        {
          id: "session-ex-1",
          session_id: "existing",
          exercise_id: "exercise-1",
          order_index: 0,
          status: "planned",
          source: "prescribed",
          planned: { sets: 1, reps: 5, load: 100 },
          sets: [],
        },
      ],
    };
    renderEditor(existing);

    // The 100 kg target, in pounds.
    const load = await screen.findByLabelText("workoutEditor.fields.weightLb");
    expect(load).toHaveValue(220.5);
    fireEvent.change(load, { target: { value: "225" } });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

    await waitFor(() => expect(mockedApi.updateSession).toHaveBeenCalled());
    const [, payload] = mockedApi.updateSession.mock.calls[0];
    expect(payload.exercises?.[0]).toMatchObject({
      planned: { load: 102.06 },
      sets: [{ planned: { weight_kg: 102.06 } }],
    });
  });

  it("shows no calorie or duration estimates until #338 provides them", async () => {
    renderEditor();

    expect(await screen.findByText("workoutEditor.fields.name")).toBeInTheDocument();
    expect(screen.queryByText(/^workoutEditor\.metrics\./)).not.toBeInTheDocument();
  });

  it("searches the exercise catalog within the API limit and adds a matching exercise", async () => {
    mockedApi.listExercises.mockImplementation(async (params) => {
      if (params?.q === "squat") {
        return {
          ...exerciseResponse,
          data: [
            {
              ...exerciseResponse.data[0],
              id: "exercise-squat",
              name: "Back squat",
            },
          ],
        };
      }
      return exerciseResponse;
    });

    renderEditor();

    await waitFor(() => {
      expect(mockedApi.listExercises).toHaveBeenCalledWith({
        q: undefined,
        limit: 100,
      });
    });

    // The form shows once the load unit is known.
    const search = await screen.findByLabelText(
      "workoutEditor.fields.exercise librarySurface.filters.search",
    );
    fireEvent.change(search, { target: { value: "squat" } });

    await waitFor(() => {
      expect(mockedApi.listExercises).toHaveBeenCalledWith({
        q: "squat",
        limit: 100,
      });
    });

    const select = screen.getByLabelText("workoutEditor.fields.exercise");
    await screen.findByRole("option", { name: "Back squat" });
    fireEvent.change(select, { target: { value: "exercise-squat" } });

    const { labelled: addButton } = addButtons();
    await waitFor(() => expect(addButton).toBeEnabled());
    fireEvent.click(addButton);

    expect(await screen.findByLabelText("workoutEditor.fields.repetitions")).toBeInTheDocument();
  });

  it("adds the chosen exercise with the plus used on phones (#289)", async () => {
    renderEditor();
    const select = await screen.findByLabelText("workoutEditor.fields.exercise");
    await screen.findByRole("option", { name: "Push up" });
    expect(addButtons().plus).toBeDisabled();

    fireEvent.change(select, { target: { value: "exercise-1" } });
    await waitFor(() => expect(addButtons().plus).toBeEnabled());
    fireEvent.click(addButtons().plus);

    expect(await screen.findByLabelText("workoutEditor.fields.repetitions")).toBeInTheDocument();
  });

  it("retries exercise catalog loading through the active error composite", async () => {
    mockedApi.listExercises.mockRejectedValueOnce(new Error("catalog failed"));
    renderEditor();

    const retry = await screen.findByRole("button", { name: "actions.retry" });
    mockedApi.listExercises.mockResolvedValue(exerciseResponse);
    fireEvent.click(retry);

    await waitFor(() => {
      expect(mockedApi.listExercises).toHaveBeenCalledTimes(2);
    });
  });

  it("surfaces persistence errors", async () => {
    mockedApi.createSession.mockRejectedValueOnce(new Error("save failed"));
    renderEditor();
    await addExercise();

    fireEvent.click(
      screen.getByRole("button", {
        name: "workoutEditor.actions.plan",
      }),
    );

    expect(await screen.findByText("workoutEditor.errors.save")).toBeInTheDocument();
    expect(apiErrorSpy).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("normalizes existing exercise data and preserves planned exercise details on save", async () => {
    const existing = {
      ...savedSession,
      id: "existing-rich",
      title: null,
      notes: null,
      planned_at: "2026-03-01T10:00:00.000Z",
      started_at: "2026-03-01T10:05:00.000Z",
      exercises: [
        {
          id: "session-ex-rich",
          session_id: "existing-rich",
          exercise_id: "exercise-1",
          order_index: 0,
          planned: {
            sets: 1,
            reps: 8,
            load: 42.5,
            rpe: 7,
            extras: { rest_after_exercise_sec: 90 },
          },
          sets: [
            {
              id: "set-1",
              session_exercise_id: "session-ex-rich",
              order_index: 0,
              status: "planned",
              source: "prescribed",
              // The workout's targets live in the set's prescription (ADR-042).
              planned: {
                reps: 7,
                weight_kg: 40,
                duration_sec: 30,
                distance_m: 400,
                rpe: 6,
                rest_sec: 45,
              },
            },
          ],
        },
        {
          id: "invalid-exercise",
          session_id: "existing-rich",
          exercise_id: null,
          order_index: 1,
          planned: null,
          sets: [],
        },
      ],
    } as unknown as api.SessionWithExercises;

    renderEditor(existing);

    expect(await screen.findByLabelText("workoutEditor.fields.repetitions")).toHaveValue(8);
    expect(screen.getByLabelText("workoutEditor.fields.weight")).toHaveValue(42.5);
    expect(screen.getByLabelText("workoutEditor.fields.duration")).toHaveValue(30);
    expect(screen.getByLabelText("logSurface.fields.distanceAmount")).toHaveValue(400);
    expect(screen.getByLabelText("workoutEditor.fields.exertion")).toHaveValue(7);
    expect(screen.getByLabelText("workoutEditor.fields.restSet")).toHaveValue(45);
    expect(screen.getByLabelText("workoutEditor.fields.restExercise")).toHaveValue(90);

    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

    await waitFor(() => {
      expect(mockedApi.updateSession).toHaveBeenCalledWith(
        "existing-rich",
        expect.objectContaining({
          title: null,
          notes: null,
          planned_at: "2026-03-01T10:00:00.000Z",
          status: "planned",
          exercises: [
            expect.objectContaining({
              planned: expect.objectContaining({
                sets: 1,
                reps: 8,
                load: 42.5,
                rpe: 7,
                extras: { rest_after_exercise_sec: 90 },
              }),
              sets: expect.arrayContaining([
                expect.objectContaining({
                  status: "planned",
                  planned: {
                    reps: 8,
                    weight_kg: 42.5,
                    duration_sec: 30,
                    distance_m: 400,
                    rpe: 7,
                    rest_sec: 45,
                  },
                }),
              ]),
            }),
          ],
        }),
      );
    });
  });

  it("plans a distance-based exercise without repetitions or duration", async () => {
    mockedApi.listExercises.mockResolvedValue({
      ...exerciseResponse,
      data: [{ ...exerciseResponse.data[0], measure: "distance_duration" }],
    });
    renderEditor();
    await addExercise();
    expect(screen.queryByLabelText("workoutEditor.fields.repetitions")).toBeNull();

    fireEvent.change(screen.getByLabelText("logSurface.fields.distanceAmount"), {
      target: { value: "5000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

    await waitFor(() => {
      expect(mockedApi.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          exercises: [
            expect.objectContaining({
              sets: [
                expect.objectContaining({
                  planned: expect.objectContaining({
                    distance_m: 5000,
                    reps: null,
                    duration_sec: null,
                  }),
                }),
              ],
            }),
          ],
        }),
      );
    });
  });

  it("shows a run's target in miles and keeps it exact until it is changed (ADR-083)", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    const run = {
      ...savedSession,
      id: "run",
      exercises: [
        {
          id: "run-row",
          session_id: "run",
          exercise_id: "exercise-1",
          distance_profile: "route",
          order_index: 1,
          status: "planned",
          source: "prescribed",
          sets: [
            {
              id: "run-set",
              order_index: 1,
              status: "planned",
              source: "prescribed",
              planned: { distance_m: 5000 },
            },
          ],
        },
      ],
    } as api.SessionWithExercises;
    const savedDistance = (call: number) =>
      mockedApi.updateSession.mock.calls[call][1].exercises?.[0].sets?.[0].planned?.distance_m;
    renderEditor(run);

    const miles = await screen.findByLabelText("logSurface.fields.distanceAmount");
    expect(miles).toHaveValue(3.11);
    const unit = screen.getByRole("combobox", { name: "logSurface.fields.distanceUnit" });
    fireEvent.change(unit, { target: { value: "km" } });
    expect(screen.getByLabelText("logSurface.fields.distanceAmount")).toHaveValue(5);
    fireEvent.change(unit, { target: { value: "mi" } });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));
    await waitFor(() => expect(mockedApi.updateSession).toHaveBeenCalledTimes(1));
    expect(savedDistance(0)).toBe(5000);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "workoutEditor.actions.plan" })).toBeEnabled(),
    );
    fireEvent.change(screen.getByLabelText("logSurface.fields.distanceAmount"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));
    await waitFor(() => expect(mockedApi.updateSession).toHaveBeenCalledTimes(2));
    expect(savedDistance(1)).toBe(4828.03);
  });

  it("converts invalid or blank optional numeric fields to null and omits exercise rest extras", async () => {
    renderEditor();
    await addExercise();

    fireEvent.change(screen.getByLabelText("workoutEditor.fields.repetitions"), {
      target: { value: "-1" },
    });
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.weight"), {
      target: { value: "" },
    });
    // Repetitions have no time or distance (US-2.11-AC01).
    expect(screen.queryByLabelText("workoutEditor.fields.duration")).toBeNull();
    expect(screen.queryByLabelText("logSurface.fields.distanceAmount")).toBeNull();
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.exertion"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.restSet"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.restExercise"), {
      target: { value: "" },
    });

    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

    await waitFor(() => {
      expect(mockedApi.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          exercises: [
            expect.objectContaining({
              planned: expect.objectContaining({
                reps: null,
                load: null,
                rpe: null,
                extras: undefined,
              }),
              sets: [
                {
                  order: 1,
                  status: "planned",
                  planned: {
                    reps: null,
                    weight_kg: null,
                    duration_sec: null,
                    distance_m: null,
                    rpe: null,
                    rest_sec: null,
                  },
                },
              ],
            }),
          ],
        }),
      );
    });
  });

  it("uses explicit plannedAt and reports the saved session through onSaved", async () => {
    const onSaved = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <WorkoutEditor
          open
          onClose={onClose}
          plannedAt="2026-04-02T08:30:00.000Z"
          onSaved={onSaved}
        />
      </QueryClientProvider>,
    );
    await addExercise();

    fireEvent.change(screen.getByLabelText("workoutEditor.fields.name"), {
      target: { value: "  Morning session  " },
    });
    fireEvent.change(screen.getByLabelText("workoutEditor.fields.notes"), {
      target: { value: "  Controlled tempo  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.plan" }));

    await waitFor(() => {
      expect(mockedApi.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Morning session",
          notes: "Controlled tempo",
          planned_at: "2026-04-02T08:30:00.000Z",
        }),
      );
      expect(onSaved).toHaveBeenCalledWith(savedSession);
    });
  });

  it("renders only the configured persistence action", async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <WorkoutEditor open onClose={onClose} actions={["plan"]} />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole("button", { name: "workoutEditor.actions.plan" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "workoutEditor.actions.start" }),
    ).not.toBeInTheDocument();
  });

  it("does not initialize or load editor content while closed", () => {
    render(
      <QueryClientProvider client={queryClient}>
        <WorkoutEditor open={false} onClose={onClose} />
      </QueryClientProvider>,
    );

    expect(screen.queryByText("workoutEditor.title")).not.toBeInTheDocument();
  });
});
