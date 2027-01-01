import type { ProgramVariantInput } from "../../../apps/backend/src/modules/programs/programs.schemas.js";

/** A valid variant: build-up weeks and one taper week, all with the same workout. */
export function programVariant(
  workoutId: string,
  { buildUpWeeks = 2, sessionsPerWeek = 2, loadFactor = 1 } = {},
): ProgramVariantInput {
  const sessions = Array.from({ length: sessionsPerWeek }, () => ({
    workout_id: workoutId,
    load_factor: loadFactor,
  }));
  return {
    name: `${buildUpWeeks + 1} weeks`,
    sessions_per_week: sessionsPerWeek,
    phases: [
      { kind: "build_up", weeks: buildUpWeeks },
      { kind: "tapering", weeks: 1 },
    ],
    weeks: Array.from({ length: buildUpWeeks + 1 }, () => ({ sessions })),
  };
}
