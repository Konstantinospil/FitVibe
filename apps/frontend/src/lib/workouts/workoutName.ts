import { TRAINING_DATA_CONFIG } from "../../config/trainingSurfaces";

/**
 * Whether a reusable workout name is within the server's bounds once trimmed
 * (ADR-052). The one check behind every form that names a workout (ADR-055):
 * saving a session as a workout and renaming one in the Library.
 */
export function isValidWorkoutName(name: string): boolean {
  const length = name.trim().length;
  return (
    length >= TRAINING_DATA_CONFIG.workoutNameMinLength &&
    length <= TRAINING_DATA_CONFIG.workoutNameMaxLength
  );
}
