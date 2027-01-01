import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExerciseCreator from "../../src/components/composites/ExerciseCreator";
import * as api from "../../src/services/api";
import { createTestQueryClient, cleanupQueryClient } from "../helpers/testQueryClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../src/services/api", async () => ({
  ...(await vi.importActual("../../src/services/api")),
  createExercise: vi.fn(),
  updateExercise: vi.fn(),
}));
const { apiError } = vi.hoisted(() => ({ apiError: vi.fn() }));
vi.mock("../../src/utils/logger", () => ({ logger: { apiError } }));

const field = (name: string) => `exerciseLibrary.creator.fields.${name}`;
const choose = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(field(name)), { target: { value } });
const exercise = {
  id: "exercise-1",
  name: "Push-up",
  owner_id: "user-1",
  measure: "repetition",
  main_vibe: "strength",
  second_vibe: null,
  main_body_part: "chest",
  auxiliary_body_part: null,
  equipment: [],
  distance_profile: null,
  is_public: false,
  description_en: null,
  description_de: null,
} as api.Exercise;

describe("ExerciseCreator", () => {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  let client: ReturnType<typeof createTestQueryClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    client = createTestQueryClient();
    vi.mocked(api.createExercise).mockResolvedValue(exercise);
    vi.mocked(api.updateExercise).mockResolvedValue(exercise);
  });
  afterEach(async () => {
    await cleanupQueryClient(client);
  });

  const show = (editing?: api.Exercise) =>
    render(
      <QueryClientProvider client={client}>
        <ExerciseCreator open exercise={editing} onClose={onClose} onSaved={onSaved} />
      </QueryClientProvider>,
    );

  it("normalizes user-entered values and saves a new exercise", async () => {
    show();
    const name = await screen.findByLabelText("exerciseLibrary.creator.fields.name");
    fireEvent.change(name, { target: { value: "  Push-up  " } });
    choose("measure", "duration");
    choose("mainVibe", "strength");
    choose("secondVibe", "endurance");
    choose("mainBodyPart", "chest");
    choose("addEquipment", "bench");
    choose("addEquipment", "band");
    choose("addEquipment", "barbell");
    fireEvent.click(screen.getAllByRole("button", { name: field("removeEquipment") })[1]);
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.save" }));

    await waitFor(() =>
      expect(api.createExercise).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Push-up",
          measure: "duration",
          main_vibe: "strength",
          second_vibe: "endurance",
          main_body_part: "chest",
          auxiliary_body_part: null,
          equipment: ["band", "bench"],
          distance_profile: null,
          description_en: null,
          is_public: false,
        }),
      ),
    );
    expect(onSaved).toHaveBeenCalledWith(exercise);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.updateExercise).not.toHaveBeenCalled();
  });

  it("edits the existing exercise instead of creating a duplicate", async () => {
    show(exercise);
    expect(await screen.findByDisplayValue("Push-up")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("exerciseLibrary.creator.fields.name"), {
      target: { value: "Push-up variation" },
    });
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.save" }));
    await waitFor(() =>
      expect(api.updateExercise).toHaveBeenCalledWith(
        "exercise-1",
        expect.objectContaining({ name: "Push-up variation", main_body_part: "chest" }),
      ),
    );
    expect(api.createExercise).not.toHaveBeenCalled();
  });

  it("retains the dialog and displays an actionable error when saving fails", async () => {
    vi.mocked(api.createExercise).mockRejectedValueOnce(new Error("offline"));
    show();
    fireEvent.change(screen.getByLabelText("exerciseLibrary.creator.fields.name"), {
      target: { value: "Squat" },
    });
    choose("measure", "repetition");
    choose("mainVibe", "strength");
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "exerciseLibrary.creator.errors.create",
    );
    expect(apiError).toHaveBeenCalledWith(
      "Failed to save exercise",
      expect.any(Error),
      "/api/v1/exercises",
      "POST",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("asks for units only with a distance, and never repeats the main values", () => {
    show();
    expect(screen.queryByLabelText("logSurface.fields.distanceUnit")).toBeNull();
    choose("measure", "distance_duration");
    expect(screen.getByLabelText("logSurface.fields.distanceUnit")).toBeInTheDocument();

    choose("mainVibe", "agility");
    choose("secondVibe", "endurance");
    choose("mainVibe", "endurance");
    expect(screen.getByLabelText(field("secondVibe"))).toHaveValue("");
    const second = within(screen.getByLabelText(field("secondVibe")));
    expect(second.queryByRole("option", { name: "vibes.endurance.name" })).toBeNull();
  });

  it("explains that a used exercise keeps its type", async () => {
    vi.mocked(api.updateExercise).mockRejectedValueOnce(
      Object.assign(new Error("refused"), {
        isAxiosError: true,
        response: { status: 409, data: { error: { code: "EXERCISE_MEASURE_IN_USE" } } },
      }),
    );
    show(exercise);
    choose("measure", "result");
    fireEvent.click(screen.getByRole("button", { name: "librarySurface.actions.save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "exerciseLibrary.creator.errors.measureInUse",
    );
  });
});
