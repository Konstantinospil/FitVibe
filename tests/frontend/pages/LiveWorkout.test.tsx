import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LiveWorkout from "../../src/pages/LiveWorkout";
import * as api from "../../src/services/api";
import * as accountApi from "../../src/services/accountApi";
import * as sessionApi from "../../src/services/sessionApi";
import type { SessionWithExercises } from "../../src/services/sessionApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";
import { takePhotoUploadFailed } from "../../src/lib/sessions/workoutPhoto";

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

vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return { ...actual, listExercises: vi.fn() };
});

vi.mock("../../src/services/accountApi", async () => {
  const actual = await vi.importActual("../../src/services/accountApi");
  return { ...actual, getUserPreferences: vi.fn() };
});

vi.mock("../../src/services/sessionApi", async () => {
  const actual = await vi.importActual("../../src/services/sessionApi");
  return {
    ...actual,
    getSession: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
    recordSet: vi.fn(),
    addSessionSet: vi.fn(),
    addSessionExercise: vi.fn(),
    skipSessionExercise: vi.fn(),
    pauseSession: vi.fn(),
    restartSetTimer: vi.fn(),
    resumeSession: vi.fn(),
    uploadSessionPhoto: vi.fn(),
  };
});

const mocked = vi.mocked(sessionApi);

const START = "2026-12-01T17:00:00.000Z";
const iso = (seconds: number) => new Date(new Date(START).getTime() + seconds * 1000).toISOString();

const liveSession = (overrides: Partial<SessionWithExercises> = {}): SessionWithExercises => ({
  id: "session-1",
  owner_id: "user-1",
  title: "Leg day",
  planned_at: START,
  planned_duration_min: 60,
  status: "in_progress",
  visibility: "private",
  started_at: START,
  paused_at: null,
  paused_seconds: 120,
  // 90 s rest after the set recorded at 600 s.
  set_started_at: iso(690),
  exercises: [
    {
      id: "se-1",
      session_id: "session-1",
      exercise_id: "squat",
      exercise_name: "Back squat",
      order_index: 1,
      status: "planned",
      source: "prescribed",
      sets: [
        {
          id: "set-1",
          order_index: 1,
          status: "completed",
          source: "prescribed",
          planned: { reps: 5, weight_kg: 100, rest_sec: 90 },
          reps: 5,
          weight_kg: 100,
          recorded_at: iso(600),
        },
        {
          id: "set-2",
          order_index: 2,
          status: "planned",
          source: "prescribed",
          planned: { reps: 5, weight_kg: 100, rest_sec: 90 },
        },
      ],
    },
    {
      id: "se-2",
      session_id: "session-1",
      exercise_id: "plank",
      exercise_name: "Plank",
      order_index: 2,
      status: "planned",
      source: "prescribed",
      sets: [
        {
          id: "set-3",
          order_index: 1,
          status: "planned",
          source: "prescribed",
          planned: { duration_sec: 60 },
        },
      ],
    },
  ],
  ...overrides,
});

/** The same workout after set-2 was recorded. */
const afterSecondSet = () => {
  const value = liveSession();
  value.exercises[0].sets[1] = {
    ...value.exercises[0].sets[1],
    status: "completed",
    reps: 6,
    weight_kg: 100,
    recorded_at: iso(630),
  };
  return value;
};

const exercises: api.ExercisesListResponse = {
  data: [
    {
      id: "lunge",
      name: "Walking lunge",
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

// axios.isAxiosError only checks this flag.
const conflict = () =>
  Object.assign(new Error("conflict"), {
    isAxiosError: true,
    response: { status: 409, data: { error: { code: "E.SESSION.NOT_ACTIVE" } } },
  });

describe("LiveWorkout", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    // Only the clock is fixed; timers and promises run normally.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso(630)));
    queryClient = createTestQueryClient();
    vi.mocked(api.listExercises).mockResolvedValue(exercises);
    mocked.getSession.mockResolvedValue(liveSession());
  });

  afterEach(async () => {
    vi.useRealTimers();
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const renderLive = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/start/session-1"]}>
          <Routes>
            <Route path="/start/:id" element={<LiveWorkout />} />
            <Route path="/sessions/:id" element={<p>Session page</p>} />
            <Route path="/" element={<p>Home page</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  const currentSet = async () =>
    (await screen.findByRole("heading", { level: 2, name: "Back squat" })).closest("form")!;

  it("cuts the rest short, then restarts the set's own time (#365)", async () => {
    mocked.restartSetTimer.mockResolvedValue(liveSession({ set_started_at: iso(615) }));
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.endRest" }));
    expect((await screen.findByText("liveWorkout.setTime")).nextSibling).toHaveTextContent("0:15");
    expect(screen.queryByText("liveWorkout.rest")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.restartSetTimer" }));
    await waitFor(() => expect(mocked.restartSetTimer).toHaveBeenCalledTimes(2));
    expect(mocked.restartSetTimer).toHaveBeenLastCalledWith("session-1");
    // The workout's own time goes on.
    expect(screen.getAllByRole("timer")[0]).toHaveTextContent("8:30");
  });

  it("shows training time without pauses, the rest left, and the set to do with its target", async () => {
    renderLive();

    const form = await currentSet();
    const [active, elapsed] = screen.getAllByRole("timer");
    // 630 s since the start, 120 s of it paused.
    expect(active).toHaveTextContent("8:30");
    expect(elapsed).toHaveTextContent("10:30");
    expect(screen.getByText("liveWorkout.rest").nextSibling).toHaveTextContent("1:00");

    expect(
      within(form).getByText("liveWorkout.current.setOf(number=2,count=2)"),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText("workoutEditor.fields.repetitions")).toHaveValue(5);
    expect(within(form).getByLabelText("logSurface.fields.weight")).toHaveValue(100);
    expect(within(form).queryByLabelText("logSurface.fields.rpe")).not.toBeInTheDocument();
    // What comes next, with its target, so the athlete can prepare for it.
    const next = screen
      .getByText("liveWorkout.current.next(number=1,count=1)")
      .closest(".training-summary-card")!;
    expect(next).toHaveTextContent("Plank");
    expect(next).toHaveTextContent("sessionDetail.duration(value=60)");
  });

  it("records what was done and moves on to the next set", async () => {
    mocked.recordSet.mockResolvedValue(afterSecondSet());
    renderLive();

    const form = await currentSet();
    fireEvent.change(within(form).getByLabelText("workoutEditor.fields.repetitions"), {
      target: { value: "6" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.completeSet" }));

    await waitFor(() =>
      expect(mocked.recordSet).toHaveBeenCalledWith("session-1", "set-2", {
        status: "completed",
        reps: 6,
        weight_kg: 100,
        duration_sec: null,
        distance_m: null,
        rpe: null,
        heart_rate_bpm: null,
      }),
    );
    expect(await screen.findByRole("heading", { level: 2, name: "Plank" })).toBeInTheDocument();
    expect(screen.getByLabelText("workoutEditor.fields.duration")).toHaveValue(60);
  });

  it("shows the target and takes load in pounds for an imperial athlete", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    mocked.recordSet.mockResolvedValue(afterSecondSet());
    renderLive();

    const form = await currentSet();
    // The 100 kg target, in pounds.
    const load = await within(form).findByLabelText("logSurface.fields.weightLb");
    expect(load).toHaveValue(220.5);
    expect(
      within(form).getByText(
        "liveWorkout.current.target(value=sessionDetail.reps(value=5) · sessionDetail.loadLb(value=220.5) · sessionDetail.rest(value=90))",
      ),
    ).toBeInTheDocument();
    fireEvent.change(load, { target: { value: "225" } });
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.completeSet" }));

    await waitFor(() =>
      expect(mocked.recordSet).toHaveBeenCalledWith("session-1", "set-2", {
        status: "completed",
        reps: 5,
        weight_kg: 102.06,
        duration_sec: null,
        distance_m: null,
        rpe: null,
        heart_rate_bpm: null,
      }),
    );
  });

  it("shows a run in kilometres and records it in metres, also after a unit change (ADR-083)", async () => {
    localStorage.clear();
    const session = liveSession();
    session.exercises[0].distance_profile = "route";
    session.exercises[0].sets[1].planned = { distance_m: 5003 };
    mocked.getSession.mockResolvedValue(session);
    mocked.recordSet.mockResolvedValue(afterSecondSet());
    renderLive();

    const form = await currentSet();
    expect(within(form).getByLabelText("logSurface.fields.distanceAmount")).toHaveValue(5.003);
    const unit = within(form).getByRole("combobox", { name: "logSurface.fields.distanceUnit" });
    fireEvent.change(unit, { target: { value: "mi" } });
    expect(within(form).getByLabelText("logSurface.fields.distanceAmount")).toHaveValue(3.11);
    expect(
      within(form).getByText(
        "liveWorkout.current.target(value=sessionDetail.distanceIn(value=3.11,unit=mi))",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.completeSet" }));

    await waitFor(() =>
      expect(mocked.recordSet).toHaveBeenCalledWith(
        "session-1",
        "set-2",
        expect.objectContaining({ status: "completed", distance_m: 5003 }),
      ),
    );
    localStorage.clear();
  });

  it("offers an optional heart rate on every set, never prefilled", async () => {
    mocked.recordSet.mockResolvedValue(afterSecondSet());
    renderLive();

    const form = await currentSet();
    const heartRate = within(form).getByLabelText("logSurface.fields.heartRate");
    expect(heartRate).toHaveValue(null);
    fireEvent.change(heartRate, { target: { value: "158" } });
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.completeSet" }));

    await waitFor(() =>
      expect(mocked.recordSet).toHaveBeenCalledWith(
        "session-1",
        "set-2",
        expect.objectContaining({ status: "completed", reps: 5, heart_rate_bpm: 158 }),
      ),
    );
  });

  it("corrects a recorded set from what was recorded, keeping its load exact", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    mocked.recordSet.mockResolvedValue(liveSession());
    renderLive();

    await currentSet();
    fireEvent.click(
      screen.getByRole("button", {
        name: "liveWorkout.actions.correctSetOf(number=1,name=Back squat)",
      }),
    );
    expect(
      await screen.findByText("liveWorkout.current.correcting(number=1,count=2)"),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Back squat" })).toHaveFocus();
    // The set that was due is shown as the next one.
    expect(screen.getByText("liveWorkout.current.next(number=2,count=2)")).toBeInTheDocument();
    const reps = screen.getByLabelText("workoutEditor.fields.repetitions");
    expect(reps).toHaveValue(5);
    fireEvent.change(reps, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.saveCorrection" }));

    await waitFor(() =>
      expect(mocked.recordSet).toHaveBeenCalledWith(
        "session-1",
        "set-1",
        expect.objectContaining({ status: "completed", reps: 4, weight_kg: 100 }),
      ),
    );
    expect(
      await screen.findByText("liveWorkout.current.setOf(number=2,count=2)"),
    ).toBeInTheDocument();
  });

  it("leaves a correction without saving", async () => {
    renderLive();

    await currentSet();
    fireEvent.click(
      screen.getByRole("button", {
        name: "liveWorkout.actions.correctSetOf(number=1,name=Back squat)",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.cancelCorrection" }));

    expect(screen.getByText("liveWorkout.current.setOf(number=2,count=2)")).toBeInTheDocument();
    expect(mocked.recordSet).not.toHaveBeenCalled();
  });

  it("marks sets and exercises added while training", async () => {
    const session = liveSession();
    session.exercises[0].sets[1].source = "added";
    session.exercises[1].source = "added";
    mocked.getSession.mockResolvedValue(session);
    renderLive();

    await currentSet();
    expect(screen.getByText("sessionDetail.prescription · sessionDetail.added")).toBeVisible();
    expect(screen.getByText("sessionDetail.added")).toBeVisible();
  });

  it("skips a set without sending values", async () => {
    mocked.recordSet.mockResolvedValue(afterSecondSet());
    renderLive();

    const form = await currentSet();
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.skipSet" }));

    await waitFor(() =>
      expect(mocked.recordSet).toHaveBeenCalledWith("session-1", "set-2", { status: "skipped" }),
    );
  });

  it("holds an invalid value back and names the field", async () => {
    renderLive();

    const form = await currentSet();
    fireEvent.change(within(form).getByLabelText("workoutEditor.fields.repetitions"), {
      target: { value: "5.5" },
    });
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.completeSet" }));

    expect(
      await screen.findByText(
        "liveWorkout.errors.invalidSet(field=workoutEditor.fields.repetitions)",
      ),
    ).toBeInTheDocument();
    expect(mocked.recordSet).not.toHaveBeenCalled();
  });

  it("pauses: the training clock stops and sets wait for Resume", async () => {
    mocked.pauseSession.mockResolvedValue(liveSession({ paused_at: iso(630) }));
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.pause" }));

    expect(await screen.findByText("liveWorkout.pausedNotice")).toBeInTheDocument();
    expect(mocked.pauseSession).toHaveBeenCalledWith("session-1");
    expect(screen.getByText("liveWorkout.clock.paused")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "liveWorkout.actions.completeSet" })).toBeDisabled();
    expect(screen.queryByText("liveWorkout.rest")).not.toBeInTheDocument();

    mocked.resumeSession.mockResolvedValue(liveSession());
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.resume" }));
    await waitFor(() => expect(mocked.resumeSession).toHaveBeenCalledWith("session-1"));
    expect(
      await screen.findByRole("button", { name: "liveWorkout.actions.completeSet" }),
    ).toBeEnabled();
  });

  it("adds a set from the last one's target with a fresh idempotency key", async () => {
    mocked.addSessionSet.mockResolvedValue(liveSession());
    renderLive();

    await currentSet();
    fireEvent.click(
      screen.getByRole("button", { name: "liveWorkout.actions.addSetTo(name=Back squat)" }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "liveWorkout.actions.addSetTo(name=Back squat)",
      }),
    );

    await waitFor(() => expect(mocked.addSessionSet).toHaveBeenCalledTimes(2));
    const [first, second] = mocked.addSessionSet.mock.calls;
    expect(first.slice(0, 3)).toEqual([
      "session-1",
      "se-1",
      { reps: 5, weight_kg: 100, rest_sec: 90 },
    ]);
    expect(typeof first[3]).toBe("string");
    expect(second[3]).not.toBe(first[3]);
  });

  it("skips an exercise and adds one from the catalogue", async () => {
    mocked.skipSessionExercise.mockResolvedValue(liveSession());
    mocked.addSessionExercise.mockResolvedValue(liveSession());
    renderLive();

    await currentSet();
    fireEvent.click(
      screen.getByRole("button", { name: "liveWorkout.actions.skipExercise(name=Plank)" }),
    );
    await waitFor(() =>
      expect(mocked.skipSessionExercise).toHaveBeenCalledWith("session-1", "se-2"),
    );

    const select = await screen.findByRole("combobox", { name: "workoutEditor.fields.exercise" });
    await within(select).findByRole("option", { name: "Walking lunge" });
    fireEvent.change(select, { target: { value: "lunge" } });
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.addExercise" }));

    await waitFor(() =>
      expect(mocked.addSessionExercise).toHaveBeenCalledWith(
        "session-1",
        "lunge",
        "end",
        expect.any(String),
      ),
    );
    expect(select).toHaveValue("");

    fireEvent.change(select, { target: { value: "lunge" } });
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.addExerciseNow" }));
    await waitFor(() =>
      expect(mocked.addSessionExercise).toHaveBeenLastCalledWith(
        "session-1",
        "lunge",
        "now",
        expect.any(String),
      ),
    );
  });

  it("adds only at the end once every set is recorded", async () => {
    const done = liveSession();
    done.exercises.forEach((exercise) =>
      exercise.sets.forEach((set) => {
        set.status = "completed";
      }),
    );
    mocked.getSession.mockResolvedValue(done);
    renderLive();

    expect(await screen.findByText("liveWorkout.current.done")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "liveWorkout.actions.addExerciseNow" }),
    ).not.toBeInTheDocument();
  });

  it("shows progress, the time on the exercise and each recorded set's time", async () => {
    const session = liveSession({ set_started_at: iso(615) });
    session.exercises[0].sets[0].work_sec = 45;
    mocked.getSession.mockResolvedValue(session);
    renderLive();

    await currentSet();
    expect(screen.getByText("liveWorkout.ofTotal(value=1,total=3)")).toBeInTheDocument();
    expect(screen.getByText("liveWorkout.exerciseTime(value=1:00)")).toBeInTheDocument();
    expect(screen.getByText(/sessionDetail.workTime\(value=0:45\)/)).toBeInTheDocument();
  });

  it("sums up time, exercises and added work before finishing", async () => {
    const session = liveSession();
    session.exercises[0].sets[1].source = "added";
    mocked.getSession.mockResolvedValue(session);
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.finish" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("timer")).toHaveTextContent("8:30");
    expect(within(dialog).getByText("liveWorkout.ofTotal(value=0,total=2)")).toBeInTheDocument();
    expect(
      within(dialog).getByText("liveWorkout.finish.added(exercises=0,sets=1)"),
    ).toBeInTheDocument();
  });

  it("shows what the server stored when a change's answer was lost", async () => {
    mocked.recordSet.mockRejectedValue(new Error("Network Error"));
    renderLive();

    const form = await currentSet();
    mocked.getSession.mockResolvedValue(afterSecondSet());
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.completeSet" }));

    expect(await screen.findByText("liveWorkout.errors.save")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: "Plank" })).toBeInTheDocument();
  });

  it("finishes as stopped early and opens the session page", async () => {
    mocked.updateSession.mockResolvedValue(
      liveSession({ status: "completed", completion_outcome: "stopped_early" }),
    );
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.finish" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("liveWorkout.finish.done").nextSibling).toHaveTextContent("1");
    expect(within(dialog).getByText("liveWorkout.finish.remaining").nextSibling).toHaveTextContent(
      "2",
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "liveWorkout.actions.saveStoppedEarly" }),
    );

    await waitFor(() =>
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", {
        status: "completed",
        completion_outcome: "stopped_early",
      }),
    );
    expect(await screen.findByText("Session page")).toBeInTheDocument();
  });

  describe("note and photo (ADR-044)", () => {
    const photo = () => new File([new Uint8Array([1, 2, 3])], "lift.jpg", { type: "image/jpeg" });
    const openFinish = async () => {
      await currentSet();
      fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.finish" }));
      return screen.findByRole("dialog");
    };
    const choosePhoto = (dialog: HTMLElement, file: File) =>
      fireEvent.change(within(dialog).getByLabelText("workoutResult.photo.add"), {
        target: { files: [file] },
      });

    beforeEach(() => {
      mocked.updateSession.mockResolvedValue(liveSession({ status: "completed" }));
    });

    it("saves the note with the finish, then uploads the photo", async () => {
      const file = photo();
      mocked.uploadSessionPhoto.mockResolvedValue({
        id: "photo-1",
        url: "/api/v1/sessions/session-1/photo/photo-1",
        mime_type: "image/jpeg",
        bytes: 3,
        uploaded_at: iso(700),
      });
      renderLive();
      const dialog = await openFinish();
      fireEvent.change(within(dialog).getByLabelText("workoutResult.note.label"), {
        target: { value: "  Felt strong  " },
      });
      const saveCompleted = within(dialog).getByRole("button", {
        name: "liveWorkout.actions.saveCompleted",
      });
      const calories = within(dialog).getByLabelText("workoutResult.calories.label");
      fireEvent.change(calories, { target: { value: "-5" } });
      fireEvent.click(saveCompleted);
      expect(within(dialog).getByText(/workoutResult\.calories\.invalid/)).toBeInTheDocument();
      expect(mocked.updateSession).not.toHaveBeenCalled();
      fireEvent.change(calories, { target: { value: "380" } });
      choosePhoto(dialog, file);
      expect(
        await within(dialog).findByRole("img", { name: "workoutResult.photo.alt" }),
      ).toBeVisible();

      fireEvent.click(saveCompleted);

      expect(await screen.findByText("Session page")).toBeInTheDocument();
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", {
        status: "completed",
        completion_outcome: "completed",
        result_note: "Felt strong",
        calories: 380,
      });
      expect(mocked.uploadSessionPhoto).toHaveBeenCalledWith("session-1", file);
      expect(takePhotoUploadFailed("session-1")).toBe(false);
    });

    it("keeps the saved workout when the photo fails, and tells the session page", async () => {
      mocked.uploadSessionPhoto.mockRejectedValue(new Error("network"));
      renderLive();
      const dialog = await openFinish();
      choosePhoto(dialog, photo());
      fireEvent.click(
        within(dialog).getByRole("button", { name: "liveWorkout.actions.saveStoppedEarly" }),
      );

      expect(await screen.findByText("Session page")).toBeInTheDocument();
      expect(takePhotoUploadFailed("session-1")).toBe(true);
    });

    it("refuses a file that is not an image before anything is sent", async () => {
      renderLive();
      const dialog = await openFinish();
      choosePhoto(dialog, new File(["%PDF"], "plan.pdf", { type: "application/pdf" }));
      expect(
        await within(dialog).findByText("workoutResult.photo.invalidType(size=5)"),
      ).toBeVisible();

      fireEvent.click(
        within(dialog).getByRole("button", { name: "liveWorkout.actions.saveCompleted" }),
      );

      expect(await screen.findByText("Session page")).toBeInTheDocument();
      expect(mocked.uploadSessionPhoto).not.toHaveBeenCalled();
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", {
        status: "completed",
        completion_outcome: "completed",
      });
    });
  });

  it("discards only after a second confirmation", async () => {
    mocked.deleteSession.mockResolvedValue(undefined);
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.finish" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "liveWorkout.actions.discard" }));
    expect(mocked.deleteSession).not.toHaveBeenCalled();
    expect(
      await within(dialog).findByText("liveWorkout.finish.discardWarning"),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "liveWorkout.actions.confirmDiscard" }),
    );

    await waitFor(() => expect(mocked.deleteSession).toHaveBeenCalledWith("session-1"));
    expect(await screen.findByText("Home page")).toBeInTheDocument();
  });

  it("warns that discarding also removes the Library workout saved from it (ADR-052)", async () => {
    mocked.getSession.mockResolvedValue(
      liveSession({ saved_workout: { id: "workout-1", name: "Leg day" } }),
    );
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.finish" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(/discardSavedWorkout/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "liveWorkout.actions.discard" }));

    expect(
      await within(dialog).findByText(/liveWorkout\.finish\.discardSavedWorkout/),
    ).toBeInTheDocument();
  });

  it("gives no workout warning when the session is not saved as one", async () => {
    renderLive();

    await currentSet();
    fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.finish" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "liveWorkout.actions.discard" }));

    expect(
      await within(dialog).findByText("liveWorkout.finish.discardWarning"),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/discardSavedWorkout/)).not.toBeInTheDocument();
  });

  it("explains when the workout has ended elsewhere", async () => {
    mocked.recordSet.mockRejectedValue(conflict());
    renderLive();

    const form = await currentSet();
    fireEvent.click(within(form).getByRole("button", { name: "liveWorkout.actions.skipSet" }));

    expect(await screen.findByText("liveWorkout.errors.notActive")).toBeInTheDocument();
  });

  it("opens the session page for a finished workout", async () => {
    mocked.getSession.mockResolvedValue(liveSession({ status: "completed" }));
    renderLive();

    expect(await screen.findByText("Session page")).toBeInTheDocument();
  });

  it("starts a planned workout from here", async () => {
    mocked.getSession.mockResolvedValue(liveSession({ status: "planned", started_at: null }));
    mocked.updateSession.mockResolvedValue(liveSession());
    renderLive();

    expect(await screen.findByText("liveWorkout.notStarted")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "workoutEditor.actions.start" }));

    await waitFor(() =>
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", { status: "in_progress" }),
    );
    expect(await currentSet()).toBeInTheDocument();
  });

  it("asks for a first exercise when the workout is empty (ADR-069)", async () => {
    mocked.getSession.mockResolvedValue(liveSession({ exercises: [], set_started_at: START }));
    renderLive();

    expect(await screen.findByText("liveWorkout.current.empty")).toBeInTheDocument();
    expect(screen.queryByText("liveWorkout.current.done")).not.toBeInTheDocument();
  });

  /** Timed rounds: 20 s of work each, counted down (ADR-069, #290). */
  describe("interval rounds", () => {
    const WORK_SEC = 20;
    /** Round 1 is done; round 2 started `runningSec` seconds before the fixed clock. */
    const interval = (runningSec: number, overrides: Partial<SessionWithExercises> = {}) => {
      const value = liveSession({ set_started_at: iso(630 - runningSec), ...overrides });
      value.exercises[0].block_id = "block-1";
      value.blocks = [
        {
          id: "block-1",
          kind: "interval",
          name: null,
          rounds: 2,
          work_sec: WORK_SEC,
          rest_sec: 10,
          round_rest_sec: null,
        },
      ];
      return value;
    };
    /** Moves the clock on and waits for the page's next tick. */
    const tickTo = async (seconds: number, expected: string) => {
      vi.setSystemTime(new Date(iso(seconds)));
      await waitFor(
        () => expect(screen.getByText("liveWorkout.work").nextSibling).toHaveTextContent(expected),
        { timeout: 3000 },
      );
    };

    it("counts the round's work down and records it when the time is up", async () => {
      mocked.getSession.mockResolvedValue(interval(5));
      mocked.recordSet.mockResolvedValue(afterSecondSet());
      renderLive();

      expect(
        await screen.findByText("liveWorkout.current.roundOf(number=2,count=2)"),
      ).toBeInTheDocument();
      await tickTo(630, "0:15");
      expect(mocked.recordSet).not.toHaveBeenCalled();

      // What the athlete entered meanwhile is saved with the round.
      fireEvent.change(screen.getByLabelText("workoutEditor.fields.repetitions"), {
        target: { value: "12" },
      });
      vi.setSystemTime(new Date(iso(630 + WORK_SEC)));
      await waitFor(() => expect(mocked.recordSet).toHaveBeenCalledTimes(1), { timeout: 3000 });
      expect(mocked.recordSet).toHaveBeenCalledWith(
        "session-1",
        "set-2",
        expect.objectContaining({ status: "completed", reps: 12, at_work_end: true }),
      );
    });

    it("catches up with the rounds that ran out while the page was in the background", async () => {
      // Three rounds of 20 s with 10 s rest; the page sleeps from round 2 past round 3.
      const second = interval(5);
      second.exercises[0].sets.push({
        ...second.exercises[0].sets[1],
        id: "set-3",
        order_index: 3,
      });
      const third = structuredClone(second);
      third.exercises[0].sets[1].status = "completed";
      third.set_started_at = iso(625 + WORK_SEC + 10);
      const done = structuredClone(third);
      done.exercises[0].sets[2].status = "completed";
      mocked.getSession.mockResolvedValue(second);
      mocked.recordSet.mockResolvedValueOnce(third).mockResolvedValueOnce(done);
      renderLive();
      await currentSet();
      await tickTo(630, "0:15");

      vi.setSystemTime(new Date(iso(900)));
      await waitFor(() => expect(mocked.recordSet).toHaveBeenCalledTimes(2), { timeout: 4000 });
      expect(mocked.recordSet.mock.calls.map(([, setId, payload]) => [setId, payload])).toEqual([
        ["set-2", expect.objectContaining({ status: "completed", at_work_end: true })],
        ["set-3", expect.objectContaining({ status: "completed", at_work_end: true })],
      ]);
    });

    it("leaves a round to the athlete when it can't be saved", async () => {
      mocked.getSession.mockResolvedValue(interval(WORK_SEC - 1));
      mocked.recordSet.mockRejectedValue(new Error("offline"));
      renderLive();
      await currentSet();
      await tickTo(632, "0:00");
      expect(await screen.findByText("liveWorkout.errors.save")).toBeInTheDocument();
      await tickTo(634, "0:00");
      expect(mocked.recordSet).toHaveBeenCalledTimes(1);

      // Recorded by hand, it ends now.
      fireEvent.click(screen.getByRole("button", { name: "liveWorkout.actions.completeSet" }));
      await waitFor(() => expect(mocked.recordSet).toHaveBeenCalledTimes(2));
      expect(mocked.recordSet.mock.calls[1][2]).not.toHaveProperty("at_work_end");
    });

    describe("screen", () => {
      const release = vi.fn().mockResolvedValue(undefined);
      const request = vi.fn().mockResolvedValue({ release });
      beforeEach(() => {
        Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
      });
      afterEach(() => {
        Reflect.deleteProperty(navigator, "wakeLock");
      });

      it("stays on during timed rounds, again after the page returns, until leaving", async () => {
        mocked.getSession.mockResolvedValue(interval(5));
        const { unmount } = renderLive();
        await currentSet();
        await waitFor(() => expect(request).toHaveBeenCalledExactlyOnceWith("screen"));
        fireEvent(document, new Event("visibilitychange"));
        await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(release).not.toHaveBeenCalled());
        unmount();
        expect(release).toHaveBeenCalled();
      });

      it.each([
        ["while paused", () => interval(5, { paused_at: iso(630) })],
        ["for ordinary sets", () => liveSession()],
      ])("may turn off %s", async (_when, value) => {
        mocked.getSession.mockResolvedValue(value());
        renderLive();
        await currentSet();
        expect(request).not.toHaveBeenCalled();
      });

      it("goes on without a wake lock when the device refuses it", async () => {
        request.mockRejectedValueOnce(new Error("low battery"));
        mocked.getSession.mockResolvedValue(interval(5));
        renderLive();
        await currentSet();
        await tickTo(632, "0:13");
      });
    });

    it("leaves a round to the athlete that ran out while the page was closed", async () => {
      mocked.getSession.mockResolvedValue(interval(WORK_SEC + 60));
      renderLive();

      await currentSet();
      await tickTo(632, "0:00");
      await tickTo(634, "0:00");
      expect(mocked.recordSet).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "liveWorkout.actions.completeSet" })).toBeEnabled();
    });

    it("holds the round's time while paused", async () => {
      mocked.getSession.mockResolvedValue(interval(5, { paused_at: iso(630) }));
      renderLive();

      await currentSet();
      await tickTo(630 + WORK_SEC * 2, "0:15");
      expect(mocked.recordSet).not.toHaveBeenCalled();
    });
  });
});
