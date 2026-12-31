import React from "react";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Library from "../../src/pages/Library";
import * as api from "../../src/services/api";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../../src/store/auth.store", () => ({
  useAuthStore: (selector: (state: any) => any) =>
    selector({ user: { id: "user-1", username: "u", email: "u@example.test" } }),
}));
vi.mock("../../src/services/api", async () => {
  const actual = await vi.importActual("../../src/services/api");
  return { ...actual, listExercises: vi.fn(), deleteExercise: vi.fn() };
});
vi.mock("../../src/components/composites/LibraryWorkouts", () => ({
  LibraryWorkouts: () => <div>library-workouts</div>,
}));
vi.mock("../../src/components/composites/ExerciseCreator", () => ({
  default: ({ open, exercise }: { open: boolean; exercise?: api.Exercise | null }) =>
    open ? <div>{exercise ? "creator-edit" : "creator-create"}</div> : null,
}));
vi.mock("../../src/components/composites/WorkoutEditor", () => ({
  default: ({
    open,
    initialExercise,
    onSaved,
  }: {
    open: boolean;
    initialExercise?: Pick<api.Exercise, "id" | "name"> | null;
    onSaved?: (saved: { id: string; status: string }) => void;
  }) =>
    open ? (
      <div>
        {initialExercise ? "workout-seeded" : "workout-empty"}
        <button type="button" onClick={() => onSaved?.({ id: "started-1", status: "in_progress" })}>
          start-workout
        </button>
        <button type="button" onClick={() => onSaved?.({ id: "planned-1", status: "planned" })}>
          plan-workout
        </button>
      </div>
    ) : null,
}));

describe("Library", () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = createTestQueryClient();
    vi.mocked(api.listExercises).mockResolvedValue({
      data: [
        {
          id: "g",
          name: "Global",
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
        {
          id: "m",
          name: "Mine",
          owner_id: "user-1",
          measure: "repetition",
          main_vibe: "strength",
          second_vibe: null,
          main_body_part: null,
          auxiliary_body_part: null,
          equipment: [],
          distance_profile: null,
          is_public: false,
          description_en: null,
          description_de: null,
        },
        {
          id: "p",
          name: "Public",
          owner_id: "user-2",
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
      total: 3,
      limit: 20,
      offset: 0,
    });
  });
  afterEach(async () => {
    await cleanupQueryClient(queryClient);
    vi.clearAllMocks();
  });

  const renderLibrary = (entry = "/library") =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[entry]}>
          <Library />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("filters by the area chosen on the body map (US-2.11-AC03)", async () => {
    renderLibrary();
    await screen.findByText("Global");
    fireEvent.click(screen.getByRole("button", { name: "bodyMap.open" }));
    await screen.findByRole("dialog");
    fireEvent.click(document.querySelector('[data-side="front"] [data-area="chest"]')!);
    await waitFor(() =>
      expect(api.listExercises).toHaveBeenLastCalledWith(
        expect.objectContaining({ body_part: "chest", offset: 0 }),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "bodyMap.done" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    const filter = screen.getByRole("combobox", { name: "librarySurface.filters.bodyArea" });
    expect(filter).toHaveValue("chest");
    fireEvent.change(filter, { target: { value: "" } });
    await waitFor(() =>
      expect(api.listExercises).toHaveBeenLastCalledWith(
        expect.objectContaining({ body_part: undefined }),
      ),
    );
  });

  it("filters by type, Vibe and equipment (US-2.11-AC03)", async () => {
    renderLibrary();
    await screen.findByText("Global");
    for (const [name, value] of [
      ["measure", "repetition"],
      ["vibe", "agility"],
      ["equipment", "horse"],
    ]) {
      fireEvent.change(screen.getByRole("combobox", { name: `librarySurface.filters.${name}` }), {
        target: { value },
      });
    }
    await waitFor(() =>
      expect(api.listExercises).toHaveBeenLastCalledWith(
        expect.objectContaining({ measure: "repetition", vibe: "agility", equipment: "horse" }),
      ),
    );
  });

  it("renders global, owned and public exercises distinctly", async () => {
    renderLibrary();
    expect(await screen.findByText("Global")).toBeInTheDocument();
    expect(screen.getByText("Mine")).toBeInTheDocument();
    expect(screen.getByText("Public")).toBeInTheDocument();
    expect(screen.getByText("librarySurface.source.global")).toBeInTheDocument();
    expect(screen.getByText("librarySurface.source.mine")).toBeInTheDocument();
    expect(screen.getByText("librarySurface.source.public")).toBeInTheDocument();
  });

  it("uses the canonical server search query", async () => {
    renderLibrary();
    await screen.findByText("Global");
    fireEvent.change(screen.getByLabelText("librarySurface.filters.search"), {
      target: { value: "squat" },
    });
    await waitFor(() =>
      expect(vi.mocked(api.listExercises)).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "squat", limit: 20, offset: 0 }),
      ),
    );
  });

  it("opens a started workout's details, and stays for a planned one", async () => {
    const DetailProbe = () => <div>details for {useParams().id}</div>;
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<Library />} />
            <Route path="/sessions/:id" element={<DetailProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("Global");
    fireEvent.click(
      screen.getAllByRole("button", { name: "librarySurface.actions.addToWorkout" })[0],
    );

    // The editor is downloaded when it first opens.
    fireEvent.click(await screen.findByRole("button", { name: "plan-workout" }));
    expect(screen.getByText("workout-seeded")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "start-workout" }));
    expect(await screen.findByText("details for started-1")).toBeInTheDocument();
  });

  it("opens recovered creator and workout editor workflows", async () => {
    renderLibrary();
    await screen.findByText("Global");
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.createExercise" }));
    expect(screen.getByText("creator-create")).toBeInTheDocument();
    fireEvent.click(
      screen.getAllByRole("button", { name: "librarySurface.actions.addToWorkout" })[0],
    );
    expect(await screen.findByText("workout-seeded")).toBeInTheDocument();
  });

  describe("archiving an exercise (ADR-055)", () => {
    const openArchive = async () => {
      renderLibrary();
      await screen.findByText("Mine");
      fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.archive" }));
      return screen.getByRole("dialog", { name: "librarySurface.archive.title" });
    };

    it("archives after confirming and closes the dialog", async () => {
      vi.mocked(api.deleteExercise).mockResolvedValue(undefined as never);
      await openArchive();
      fireEvent.click(
        screen.getByRole("button", { name: "librarySurface.actions.confirmArchive" }),
      );

      await waitFor(() => expect(api.deleteExercise).toHaveBeenCalledWith("m"));
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "librarySurface.archive.title" }),
        ).not.toBeInTheDocument(),
      );
    });

    it("keeps the dialog open with an error when archiving fails", async () => {
      vi.mocked(api.deleteExercise).mockRejectedValue(new Error("network"));
      await openArchive();
      fireEvent.click(
        screen.getByRole("button", { name: "librarySurface.actions.confirmArchive" }),
      );

      expect(await screen.findByText("librarySurface.archive.error")).toBeInTheDocument();
      expect(screen.getByRole("dialog", { name: "librarySurface.archive.title" })).toBeVisible();
    });
  });

  describe("tabs (ADR-052)", () => {
    it("switches between exercises and saved workouts", async () => {
      renderLibrary();
      expect(await screen.findByText("Global")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "librarySurface.sections.exercises" }),
      ).toHaveAttribute("aria-pressed", "true");

      fireEvent.click(screen.getByRole("button", { name: "librarySurface.sections.workouts" }));

      expect(await screen.findByText("library-workouts")).toBeInTheDocument();
      expect(screen.queryByText("Global")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("librarySurface.filters.search")).not.toBeInTheDocument();
    });

    it("opens on the workouts tab from its link, without loading exercises", async () => {
      renderLibrary("/library?tab=workouts");

      expect(await screen.findByText("library-workouts")).toBeInTheDocument();
      expect(vi.mocked(api.listExercises)).not.toHaveBeenCalled();
    });

    it("falls back to exercises for an unknown tab", async () => {
      renderLibrary("/library?tab=unknown");

      expect(await screen.findByText("Global")).toBeInTheDocument();
    });
  });
});
export {};
