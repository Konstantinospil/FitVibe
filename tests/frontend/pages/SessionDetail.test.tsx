import React from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SessionDetail from "../../src/pages/SessionDetail";
import * as sessionApi from "../../src/services/sessionApi";
import * as accountApi from "../../src/services/accountApi";
import * as workoutApi from "../../src/services/workoutApi";
import type { SessionWithExercises } from "../../src/services/sessionApi";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";
import { markPhotoUploadFailed, takePhotoUploadFailed } from "../../src/lib/sessions/workoutPhoto";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options && "value" in options ? `${key}=${String(options.value)}` : key,
    i18n: { language: "en" },
  }),
}));

let currentUserId: string | null = "user-1";
vi.mock("../../src/store/auth.store", () => ({
  useAuthStore: (
    selector: (state: { user: { id: string } | null; isAuthenticated: boolean }) => unknown,
  ) => selector({ user: currentUserId ? { id: currentUserId } : null, isAuthenticated: true }),
}));
vi.mock("../../src/services/accountApi", () => ({
  getCurrentUser: vi.fn(),
  getUserPreferences: vi.fn(),
}));

vi.mock("../../src/services/workoutApi", () => ({
  saveWorkout: vi.fn(),
}));

vi.mock("../../src/services/sessionApi", async () => {
  const actual = await vi.importActual("../../src/services/sessionApi");
  return {
    ...actual,
    getSession: vi.fn(),
    updateSession: vi.fn(),
    cloneSession: vi.fn(),
    getSessionVibeChanges: vi.fn(),
    uploadSessionPhoto: vi.fn(),
    deleteSessionPhoto: vi.fn(),
  };
});

const mocked = vi.mocked(sessionApi);

const baseSession = (overrides: Partial<SessionWithExercises> = {}): SessionWithExercises => ({
  id: "session-1",
  owner_id: "user-1",
  title: "Leg day",
  planned_at: "2026-12-01T17:00:00.000Z",
  planned_duration_min: 90,
  status: "planned",
  visibility: "private",
  notes: "Bring belt",
  exercises: [
    {
      id: "se-1",
      session_id: "session-1",
      exercise_id: "squat",
      exercise_name: "Back squat",
      order_index: 1,
      status: "planned",
      source: "prescribed",
      planned: { sets: 2, reps: 5, load: 100 },
      sets: [
        {
          id: "set-1",
          order_index: 1,
          status: "planned",
          source: "prescribed",
          planned: { reps: 5, weight_kg: 100, rest_sec: 120 },
        },
        {
          id: "set-2",
          order_index: 2,
          status: "completed",
          source: "prescribed",
          planned: { reps: 5 },
          reps: 4,
          weight_kg: 100,
          recorded_at: "2026-12-01T17:20:00Z",
        },
        {
          id: "set-3",
          order_index: 3,
          status: "skipped",
          source: "prescribed",
          planned: { reps: 3 },
        },
      ],
    },
  ],
  ...overrides,
});

describe("SessionDetail", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    currentUserId = "user-1";
    queryClient = createTestQueryClient();
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "metric",
      bodyWeightUnit: "kg",
      loadUnit: "kg",
    });
    mocked.getSession.mockResolvedValue(baseSession());
  });

  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const renderDetail = (id = "session-1") =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/sessions/${id}`]}>
          <Routes>
            <Route path="/sessions/:id" element={<SessionDetail />} />
            <Route path="/start/:id" element={<p>live workout</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("shows the schedule with its length, visibility, notes and every exercise and set", async () => {
    renderDetail();

    expect(await screen.findByRole("heading", { level: 1, name: "Leg day" })).toBeInTheDocument();
    const range = new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).formatRange(new Date("2026-12-01T17:00:00.000Z"), new Date("2026-12-01T18:30:00.000Z"));
    // Intl output contains narrow spaces that the default text matcher normalises away.
    expect(screen.getByText(/^sessionDetail\.plannedAt=/).textContent).toBe(
      `sessionDetail.plannedAt=${range}`,
    );
    expect(
      screen.getByText("sessionDetail.visibility=visibility.labels.private"),
    ).toBeInTheDocument();
    expect(screen.getByText("Bring belt")).toBeInTheDocument();
    expect(screen.getByText("Back squat")).toBeInTheDocument();
    expect(
      screen.getByText("sessionDetail.sets=2 · sessionDetail.reps=5 · sessionDetail.load=100"),
    ).toBeInTheDocument();
    // Planned sets show their target, completed sets what was done next to the
    // target, skipped sets are labelled as skipped (ADR-042).
    expect(screen.getAllByText("sessionDetail.prescription")).toHaveLength(2);
    expect(screen.getByText("sessionDetail.actual")).toBeInTheDocument();
    expect(screen.getByText("sessionDetail.skipped")).toBeInTheDocument();
    expect(
      screen.getByText("sessionDetail.reps=5 · sessionDetail.load=100 · sessionDetail.rest=120"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "sessionDetail.reps=4 · sessionDetail.load=100 (sessionDetail.target=sessionDetail.reps=5)",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("sessionDetail.reps=3")).toBeInTheDocument();
  });

  it("heads an interval block's exercises with the block (ADR-046)", async () => {
    const session = baseSession();
    mocked.getSession.mockResolvedValue({
      ...session,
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
      exercises: session.exercises.map((exercise) => ({ ...exercise, block_id: "block-1" })),
    });
    renderDetail();

    expect(await screen.findByText("Tabata")).toBeInTheDocument();
    expect(screen.getByText("sessionBlocks.kind.interval")).toBeInTheDocument();
    expect(
      screen.getByText("sessionBlocks.rounds · sessionBlocks.work=20 · sessionDetail.rest=10"),
    ).toBeInTheDocument();
    // The block heads its first member.
    const blockTitle = screen.getByText("Tabata");
    const memberTitle = screen.getByText("Back squat");
    expect(
      blockTitle.compareDocumentPosition(memberTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says when a completed workout was stopped early", async () => {
    mocked.getSession.mockResolvedValue(
      baseSession({
        status: "completed",
        completed_at: "2026-12-01T18:00:00.000Z",
        completion_outcome: "stopped_early",
        points: 12,
      }),
    );
    renderDetail();

    expect(await screen.findByText("sessionDetail.stoppedEarly")).toBeInTheDocument();
  });

  it("starts a planned session and opens the live workout", async () => {
    mocked.updateSession.mockResolvedValue(
      baseSession({ status: "in_progress", started_at: "2026-12-01T17:01:00.000Z" }),
    );
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: "workoutEditor.actions.start" }));

    await waitFor(() =>
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", { status: "in_progress" }),
    );
    expect(await screen.findByText("live workout")).toBeInTheDocument();
  });

  it("offers to continue a workout in progress", async () => {
    mocked.getSession.mockResolvedValue(
      baseSession({ status: "in_progress", started_at: "2026-12-01T17:01:00.000Z" }),
    );
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: "sessionDetail.continue" }));

    expect(await screen.findByText("live workout")).toBeInTheDocument();
  });

  it("does not offer to continue someone else's workout", async () => {
    currentUserId = "user-2";
    mocked.getSession.mockResolvedValue(
      baseSession({ status: "in_progress", started_at: "2026-12-01T17:01:00.000Z" }),
    );
    renderDetail();

    expect(await screen.findByText(/^sessionDetail\.startedAt=/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "sessionDetail.continue" }),
    ).not.toBeInTheDocument();
  });

  it("reports a failed start", async () => {
    mocked.updateSession.mockRejectedValue(new Error("offline"));
    renderDetail();

    fireEvent.click(await screen.findByRole("button", { name: "workoutEditor.actions.start" }));

    expect(await screen.findByText("sessionDetail.saveError")).toBeInTheDocument();
  });

  it("reuses the session as a private copy at the chosen time and opens the copy", async () => {
    mocked.cloneSession.mockResolvedValue(baseSession({ id: "copy-1" }));
    renderDetail();
    const reuse = await screen.findByRole("button", { name: "sessionDetail.reuse" });
    expect(reuse).toBeDisabled();

    fireEvent.change(screen.getByLabelText("sessionDetail.reuseDate"), {
      target: { value: "2026-12-08T07:30" },
    });
    fireEvent.click(reuse);

    await waitFor(() =>
      expect(mocked.cloneSession).toHaveBeenCalledWith("session-1", {
        planned_at: new Date("2026-12-08T07:30").toISOString(),
        plan_id: null,
        visibility: "private",
        recurrence_rule: null,
        include_actual: false,
      }),
    );
    // The page moves on to the copy and loads it.
    await waitFor(() => expect(mocked.getSession).toHaveBeenCalledWith("copy-1"));
  });

  it("reports a failed reuse and stays on the session", async () => {
    mocked.cloneSession.mockRejectedValue(new Error("offline"));
    renderDetail();
    fireEvent.change(await screen.findByLabelText("sessionDetail.reuseDate"), {
      target: { value: "2026-12-08T07:30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "sessionDetail.reuse" }));

    expect(await screen.findByText("sessionDetail.saveError")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Leg day" })).toBeInTheDocument();
  });

  it("shows each Vibe a completed workout moved, in the usual Vibe order", async () => {
    mocked.getSession.mockResolvedValue(
      baseSession({ status: "completed", completed_at: "2026-12-01T18:20:00.000Z", points: 42 }),
    );
    mocked.getSessionVibeChanges.mockResolvedValue({
      session_id: "session-1",
      changes: [
        { domain_code: "endurance", previous_level: 9.8, new_level: 13.8, change: 4, points: 8 },
        { domain_code: "strength", previous_level: 0, new_level: 12.5, change: 12.5, points: 25 },
      ],
    });
    renderDetail();

    const panel = (await screen.findByText("vibeChanges.title")).closest<HTMLElement>(
      ".training-panel",
    )!;
    const rows = await within(panel).findAllByRole("listitem");
    // One metric card per Vibe: name, signed change, then the new level.
    expect(rows.map((row) => row.textContent)).toEqual([
      "vibes.strength.name+12.5vibeChanges.level=12.5 · homeSurface.session.points",
      "vibes.endurance.name+4vibeChanges.level=13.8 · homeSurface.session.points",
    ]);
    expect(rows[0].querySelector('[data-component="metric-card"]')).not.toBeNull();
    expect(mocked.getSessionVibeChanges).toHaveBeenCalledWith("session-1");
  });

  it("asks for Vibe changes only once points are in, and only for the owner", async () => {
    mocked.getSession.mockResolvedValue(baseSession({ status: "completed", points: null }));
    const { unmount } = renderDetail();
    expect(await screen.findByText("sessionDetail.pointsPending")).toBeInTheDocument();
    expect(screen.queryByText("vibeChanges.title")).not.toBeInTheDocument();
    unmount();

    currentUserId = "user-2";
    mocked.getSession.mockResolvedValue(baseSession({ status: "completed", points: 42 }));
    renderDetail();
    expect(await screen.findByText("homeSurface.session.points")).toBeInTheDocument();
    expect(screen.queryByText("vibeChanges.title")).not.toBeInTheDocument();
    expect(mocked.getSessionVibeChanges).not.toHaveBeenCalled();
  });

  it("says when a workout moved no Vibe, and offers a retry when the changes fail", async () => {
    mocked.getSession.mockResolvedValue(baseSession({ status: "completed", points: 0 }));
    mocked.getSessionVibeChanges.mockResolvedValueOnce({ session_id: "session-1", changes: [] });
    const { unmount } = renderDetail();
    expect(await screen.findByText("vibeChanges.none")).toBeInTheDocument();
    unmount();
    await cleanupQueryClient(queryClient);
    queryClient = createTestQueryClient();

    mocked.getSessionVibeChanges.mockRejectedValueOnce(new Error("offline"));
    mocked.getSessionVibeChanges.mockResolvedValueOnce({ session_id: "session-1", changes: [] });
    renderDetail();
    expect(await screen.findByText("vibeChanges.loadError")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
    expect(await screen.findByText("vibeChanges.none")).toBeInTheDocument();
  });

  it("shows a set's heart rate when one was recorded", async () => {
    const session = baseSession({ status: "completed", points: 10 });
    session.exercises[0].sets[1] = { ...session.exercises[0].sets[1], heart_rate_bpm: 151 };
    mocked.getSession.mockResolvedValue(session);
    mocked.getSessionVibeChanges.mockResolvedValue({ session_id: "session-1", changes: [] });
    renderDetail();

    expect(await screen.findByText(/sessionDetail\.heartRate=151/)).toBeInTheDocument();
  });

  it("shows load in pounds for an imperial athlete", async () => {
    vi.mocked(accountApi.getUserPreferences).mockResolvedValue({
      language: "en",
      measurementSystem: "imperial",
      bodyWeightUnit: "lb",
      loadUnit: "lb",
    });
    renderDetail();

    expect(
      await screen.findByText(
        "sessionDetail.sets=2 · sessionDetail.reps=5 · sessionDetail.loadLb=220.5",
      ),
    ).toBeInTheDocument();
  });

  it("shows awarded points on a completed session, or that they are pending", async () => {
    mocked.getSession.mockResolvedValue(
      baseSession({ status: "completed", completed_at: "2026-12-01T18:20:00.000Z", points: 42 }),
    );
    const { unmount } = renderDetail();
    expect(await screen.findByText("homeSurface.session.points")).toBeInTheDocument();
    expect(screen.getByText(/^sessionDetail\.completedAt=/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "workoutEditor.actions.start" }),
    ).not.toBeInTheDocument();
    unmount();
    await cleanupQueryClient(queryClient);
    queryClient = createTestQueryClient();

    mocked.getSession.mockResolvedValue(baseSession({ status: "completed", points: null }));
    renderDetail();
    expect(await screen.findByText("sessionDetail.pointsPending")).toBeInTheDocument();
  });

  it("shares a completed workout to the feed and can withdraw it (US-3.2)", async () => {
    const completed = baseSession({ status: "completed", points: 42 });
    mocked.getSession.mockResolvedValue(completed);
    mocked.updateSession.mockResolvedValueOnce({ ...completed, visibility: "public" });
    renderDetail();

    const share = await screen.findByRole("button", { name: "sessionDetail.shareToFeed" });
    expect(share).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(share);

    await waitFor(() =>
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", { visibility: "public" }),
    );
    const stop = await screen.findByRole("button", { name: "sessionDetail.stopSharing" });
    expect(stop).toHaveAttribute("aria-pressed", "true");

    mocked.updateSession.mockResolvedValueOnce({ ...completed, visibility: "private" });
    fireEvent.click(stop);
    await waitFor(() =>
      expect(mocked.updateSession).toHaveBeenLastCalledWith("session-1", {
        visibility: "private",
      }),
    );
    expect(await screen.findByRole("button", { name: "sessionDetail.shareToFeed" })).toBeVisible();
  });

  it("offers sharing only to the owner of a completed workout", async () => {
    renderDetail();
    expect(await screen.findByText("Back squat")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "sessionDetail.shareToFeed" }),
    ).not.toBeInTheDocument();

    cleanup();
    await cleanupQueryClient(queryClient);
    queryClient = createTestQueryClient();
    currentUserId = "user-2";
    mocked.getSession.mockResolvedValue(baseSession({ status: "completed", visibility: "public" }));
    renderDetail();
    expect(await screen.findByText("Back squat")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "sessionDetail.stopSharing" }),
    ).not.toBeInTheDocument();
  });

  it("says when a workout was copied from the feed", async () => {
    mocked.getSession.mockResolvedValue(baseSession({ source_session_id: "shared-1" }));
    renderDetail();
    expect(await screen.findByText("sessionDetail.copiedFromFeed")).toBeInTheDocument();
  });

  it("offers no start or reuse to someone who does not own the session", async () => {
    currentUserId = "user-2";
    renderDetail();

    expect(await screen.findByText("Back squat")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "workoutEditor.actions.start" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "sessionDetail.reuse" })).not.toBeInTheDocument();
  });

  it("after a reload, takes the owner from the profile and still offers the owner's actions", async () => {
    currentUserId = null;
    vi.mocked(accountApi.getCurrentUser).mockResolvedValue({
      id: "user-1",
    } as Awaited<ReturnType<typeof accountApi.getCurrentUser>>);
    renderDetail();

    expect(
      await screen.findByRole("button", { name: "workoutEditor.actions.start" }),
    ).toBeInTheDocument();
    expect(mocked.getSession).toHaveBeenCalledWith("session-1");
    expect(accountApi.getCurrentUser).toHaveBeenCalled();
  });

  describe("note, calories and photo (ADR-044, ADR-086)", () => {
    const photo = {
      id: "photo-1",
      url: "/api/v1/sessions/session-1/photo/photo-1",
      mime_type: "image/jpeg",
      bytes: 2048,
      uploaded_at: "2026-12-01T18:10:00.000Z",
    };
    const completed = (overrides: Partial<SessionWithExercises> = {}) =>
      baseSession({ status: "completed", points: 40, result_note: "Felt strong", ...overrides });
    const panel = async () =>
      (await screen.findByText("workoutResult.title")).closest<HTMLElement>(".training-panel")!;

    beforeEach(() => {
      mocked.getSessionVibeChanges.mockResolvedValue({ session_id: "session-1", changes: [] });
    });

    it("lets the owner edit the note; saving waits for a change", async () => {
      mocked.getSession.mockResolvedValue(completed());
      mocked.updateSession.mockResolvedValue(completed({ result_note: "Felt strong, knee fine" }));
      renderDetail();
      const result = await panel();
      const save = within(result).getByRole("button", { name: "workoutResult.save" });
      expect(within(result).getByLabelText("workoutResult.note.label")).toHaveValue("Felt strong");
      expect(save).toBeDisabled();

      fireEvent.change(within(result).getByLabelText("workoutResult.note.label"), {
        target: { value: "Felt strong, knee fine" },
      });
      fireEvent.click(save);

      expect(await within(result).findByText("workoutResult.saved")).toBeInTheDocument();
      expect(mocked.updateSession).toHaveBeenCalledWith("session-1", {
        result_note: "Felt strong, knee fine",
        calories: null,
      });
    });

    it("lets the owner enter, correct and remove the calories", async () => {
      mocked.getSession.mockResolvedValue(completed({ calories: 300 }));
      mocked.updateSession.mockImplementation((_id, changes) =>
        Promise.resolve(completed({ calories: changes.calories })),
      );
      renderDetail();
      const result = await panel();
      const field = within(result).getByLabelText("workoutResult.calories.label");
      const save = within(result).getByRole("button", { name: "workoutResult.save" });
      expect(field).toHaveValue(300);

      fireEvent.change(field, { target: { value: "20001" } });
      fireEvent.click(save);
      expect(await within(result).findByText("workoutResult.calories.invalid")).toBeInTheDocument();
      expect(mocked.updateSession).not.toHaveBeenCalled();

      for (const [text, calories] of [
        ["450", 450],
        ["", null],
      ] as const) {
        fireEvent.change(field, { target: { value: text } });
        fireEvent.click(save);
        await waitFor(() =>
          expect(mocked.updateSession).toHaveBeenLastCalledWith("session-1", {
            result_note: "Felt strong",
            calories,
          }),
        );
        await waitFor(() => expect(save).toBeDisabled());
      }
    });

    it("has no calories field before the workout is finished", async () => {
      mocked.getSession.mockResolvedValue(baseSession());
      renderDetail();
      await screen.findByText("sessionDetail.reuseDate");
      expect(screen.queryByLabelText("workoutResult.calories.label")).not.toBeInTheDocument();
    });

    it("uploads a chosen photo and shows it", async () => {
      mocked.getSession.mockResolvedValue(completed());
      mocked.uploadSessionPhoto.mockResolvedValue(photo);
      renderDetail();
      const result = await panel();
      const file = new File([new Uint8Array([1])], "lift.png", { type: "image/png" });

      fireEvent.change(within(result).getByLabelText("workoutResult.photo.add"), {
        target: { files: [file] },
      });

      expect(await within(result).findByText("workoutResult.photo.added")).toBeInTheDocument();
      expect(mocked.uploadSessionPhoto).toHaveBeenCalledWith("session-1", file);
      expect(within(result).getByRole("img", { name: "workoutResult.photo.alt" })).toHaveAttribute(
        "src",
        photo.url,
      );
    });

    it("explains a refused upload", async () => {
      mocked.getSession.mockResolvedValue(completed());
      mocked.uploadSessionPhoto.mockRejectedValue(
        Object.assign(new Error("refused"), {
          isAxiosError: true,
          response: { status: 422, data: { error: { code: "E.UPLOAD.MALWARE_DETECTED" } } },
        }),
      );
      renderDetail();
      const result = await panel();
      fireEvent.change(within(result).getByLabelText("workoutResult.photo.add"), {
        target: { files: [new File([new Uint8Array([1])], "x.png", { type: "image/png" })] },
      });
      expect(await within(result).findByText("workoutResult.photo.rejected")).toBeVisible();
    });

    it("removes the photo only after confirmation", async () => {
      mocked.getSession.mockResolvedValue(completed({ photo }));
      mocked.deleteSessionPhoto.mockResolvedValue(undefined);
      renderDetail();
      const result = await panel();

      fireEvent.click(within(result).getByRole("button", { name: "workoutResult.photo.remove" }));
      expect(mocked.deleteSessionPhoto).not.toHaveBeenCalled();
      const confirm = await screen.findByRole("dialog", {
        name: "workoutResult.photo.removeTitle",
      });
      fireEvent.click(within(confirm).getByRole("button", { name: "workoutResult.photo.remove" }));

      expect(await within(result).findByText("workoutResult.photo.removed")).toBeInTheDocument();
      expect(mocked.deleteSessionPhoto).toHaveBeenCalledWith("session-1");
      expect(within(result).queryByRole("img")).not.toBeInTheDocument();
    });

    it("says once that the photo did not upload when the workout was finished", async () => {
      mocked.getSession.mockResolvedValue(completed());
      markPhotoUploadFailed("session-1");
      renderDetail();
      const result = await panel();
      expect(within(result).getByText("workoutResult.photo.finishUploadFailed")).toBeVisible();
      expect(takePhotoUploadFailed("session-1")).toBe(false);
    });

    it("shows anyone else the note, without an editor", async () => {
      currentUserId = "user-2";
      mocked.getSession.mockResolvedValue(completed());
      renderDetail();
      const result = await panel();
      expect(within(result).getByText("Felt strong")).toBeInTheDocument();
      expect(within(result).queryByRole("textbox")).not.toBeInTheDocument();
      expect(within(result).queryByRole("button")).not.toBeInTheDocument();
    });

    it("shows anyone else nothing when there is no note", async () => {
      currentUserId = "user-2";
      mocked.getSession.mockResolvedValue(completed({ result_note: null }));
      renderDetail();
      expect(await screen.findByText("Back squat")).toBeInTheDocument();
      expect(screen.queryByText("workoutResult.title")).not.toBeInTheDocument();
    });

    it("has nothing to edit before the workout is done", async () => {
      renderDetail();
      expect(await screen.findByText("Back squat")).toBeInTheDocument();
      expect(screen.queryByText("workoutResult.title")).not.toBeInTheDocument();
    });
  });

  describe("save as workout (ADR-052, US-4.6-AC01)", () => {
    it("saves the session under its title, or a name the owner gives, and says so", async () => {
      vi.mocked(workoutApi.saveWorkout).mockResolvedValue({
        id: "workout-1",
        name: "Heavy legs",
      } as workoutApi.WorkoutCard);
      renderDetail();

      const name = await screen.findByLabelText("sessionDetail.workout.name");
      expect(name).toHaveValue("Leg day");
      fireEvent.change(name, { target: { value: "  Heavy legs  " } });
      fireEvent.click(screen.getByRole("button", { name: "sessionDetail.workout.save" }));

      await waitFor(() =>
        expect(workoutApi.saveWorkout).toHaveBeenCalledWith({
          session_id: "session-1",
          name: "Heavy legs",
        }),
      );
      expect(await screen.findByText("sessionDetail.workout.saved")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "sessionDetail.workout.open" })).toHaveAttribute(
        "href",
        "/library?tab=workouts",
      );
    });

    it("says the session is already in the Library", async () => {
      mocked.getSession.mockResolvedValue(
        baseSession({ saved_workout: { id: "workout-1", name: "Leg day" } }),
      );
      renderDetail();

      expect(await screen.findByText("sessionDetail.workout.saved")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "sessionDetail.workout.save" }),
      ).not.toBeInTheDocument();
    });

    it("needs a valid name and at least one exercise", async () => {
      renderDetail();
      const name = await screen.findByLabelText("sessionDetail.workout.name");
      fireEvent.change(name, { target: { value: " a " } });
      expect(screen.getByRole("button", { name: "sessionDetail.workout.save" })).toBeDisabled();

      cleanup();
      mocked.getSession.mockResolvedValue(baseSession({ exercises: [] }));
      renderDetail();
      expect(await screen.findByText("sessionDetail.workout.needsExercises")).toBeInTheDocument();
    });

    it("reports a failed save", async () => {
      vi.mocked(workoutApi.saveWorkout).mockRejectedValue(new Error("offline"));
      renderDetail();
      fireEvent.click(await screen.findByRole("button", { name: "sessionDetail.workout.save" }));

      expect(await screen.findByText("sessionDetail.workout.error")).toBeInTheDocument();
    });

    it("is offered to the owner only, and not for a canceled session", async () => {
      mocked.getSession.mockResolvedValue(baseSession({ status: "canceled" }));
      renderDetail();
      expect(await screen.findByText("Back squat")).toBeInTheDocument();
      expect(screen.queryByText("sessionDetail.workout.title")).not.toBeInTheDocument();

      cleanup();
      currentUserId = "someone-else";
      mocked.getSession.mockResolvedValue(baseSession({ visibility: "public" }));
      renderDetail();
      expect(await screen.findByText("Back squat")).toBeInTheDocument();
      expect(screen.queryByText("sessionDetail.workout.title")).not.toBeInTheDocument();
    });
  });

  it("offers no reuse for a canceled session", async () => {
    mocked.getSession.mockResolvedValue(baseSession({ status: "canceled" }));
    renderDetail();

    expect(await screen.findByText("Back squat")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "sessionDetail.reuse" })).not.toBeInTheDocument();
  });

  it("lists a session without exercises", async () => {
    mocked.getSession.mockResolvedValue(baseSession({ exercises: [] }));
    renderDetail();

    expect(await screen.findByText("sessionDetail.empty")).toBeInTheDocument();
  });

  it("offers a retry when the session cannot be loaded", async () => {
    mocked.getSession.mockRejectedValueOnce(new Error("missing"));
    renderDetail();

    expect(await screen.findByText("sessionDetail.loadError")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "actions.retry" }));
    expect(await screen.findByText("Back squat")).toBeInTheDocument();
  });
});
